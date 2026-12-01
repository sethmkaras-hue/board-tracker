from contextlib import contextmanager, suppress
from dataclasses import dataclass
import hashlib
import logging
import os
import re
import secrets
import ssl
import time
from urllib.parse import urlsplit

from fastapi import Depends, HTTPException, Request
from ldap3 import BASE, NONE, Connection, Server, Tls
from ldap3.core.exceptions import (
    LDAPBindError, LDAPCertificateError, LDAPException, LDAPInsufficientAccessRightsResult,
    LDAPInvalidCredentialsResult, LDAPNoSuchObjectResult, LDAPSizeLimitExceededResult,
    LDAPSSLConfigurationError, LDAPStartTLSError,
)
from ldap3.utils.conv import escape_filter_chars
from sqlalchemy import select

from .db import database, lock_writes
from .models import LoginAttempt, Person, SessionRecord

log = logging.getLogger(__name__)


def enabled(name):
    return os.getenv(name, "").lower() in ("true", "1")


HOME_ACCOUNTS = {
    "home.admin": ("Home Admin", "HOME_ADMIN_PASSWORD"),
    "home.user": ("Home User", "HOME_USER_PASSWORD"),
}


def home_auth():
    return os.getenv("AUTH_MODE") == "development"


def validate_config():
    if home_auth():
        if os.getenv("APP_ENV") != "development":
            raise RuntimeError("Development authentication requires APP_ENV=development")
        passwords = [os.getenv(key) for _, key in HOME_ACCOUNTS.values()]
        if any(not password or password == "CHANGE_ME" for password in passwords) or len(set(passwords)) != 2:
            raise RuntimeError("Set distinct HOME_ADMIN_PASSWORD and HOME_USER_PASSWORD values")
        return
    if os.getenv("APP_ENV", "production") == "production":
        if enabled("DEV_AUTH"):
            raise RuntimeError("DEV_AUTH must be disabled in production")
        validate_ldap_config()
    elif not (enabled("DEV_AUTH") and os.getenv("APP_ENV") == "development") and (
        os.getenv("LDAP_URL") or "LDAP_BIND_MODE" in os.environ
    ):
        validate_ldap_config()


def ldap_bind_mode():
    mode = os.getenv("LDAP_BIND_MODE", "search").strip().lower()
    if mode not in ("direct", "search"):
        raise RuntimeError("LDAP_BIND_MODE must be direct or search")
    return mode


def ldap_username_attribute():
    attribute = os.getenv("LDAP_USERNAME_ATTRIBUTE", "sAMAccountName")
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9-]*", attribute):
        raise RuntimeError("Invalid LDAP username attribute")
    return attribute


def ldap_email_domains():
    return {value.strip().lower() for value in os.getenv("LDAP_EMAIL_DOMAINS", "").split(",") if value.strip()}


def validate_ldap_config():
    mode = ldap_bind_mode()
    required = ("LDAP_DOMAIN",) if mode == "direct" else ("LDAP_BASE_DN", "LDAP_BIND_DN", "LDAP_BIND_PASSWORD")
    for name in ("LDAP_URL", *required):
        if not os.getenv(name):
            raise RuntimeError(f"Missing {name}")
    if mode == "direct" and not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", os.environ["LDAP_DOMAIN"]):
        raise RuntimeError("Invalid LDAP_DOMAIN")
    ldap_username_attribute()
    return ldap_server()


def ldap_server():
    url = urlsplit(os.environ["LDAP_URL"])
    starttls = url.scheme == "ldap" and enabled("LDAP_STARTTLS")
    if url.scheme != "ldaps" and not starttls:
        raise RuntimeError("LDAP requires LDAPS or StartTLS")
    if not url.hostname or url.username or url.password or url.path not in ("", "/") or url.query or url.fragment:
        raise RuntimeError("Invalid LDAP URL")
    tls = Tls(validate=ssl.CERT_REQUIRED, ca_certs_file=os.getenv("LDAP_CA_FILE") or None, sni=url.hostname)
    return Server(url.hostname, port=url.port, use_ssl=not starttls, tls=tls, get_info=NONE, connect_timeout=6), starttls


@contextmanager
def ldap_connection(server, starttls, identity=None, password=None):
    connection = Connection(server, identity, password, receive_timeout=8,
                            raise_exceptions=True, auto_referrals=False)
    try:
        connection.open(read_server_info=False)
        if starttls and not connection.start_tls(read_server_info=False):
            raise LDAPStartTLSError("StartTLS failed")
        if identity is not None and not connection.bind(read_server_info=False):
            raise LDAPBindError("Bind failed")
        yield connection
    finally:
        # Cleanup failures must not mask a failed bind or search.
        with suppress(LDAPException, OSError):
            connection.unbind()
        # Failed TLS setup or unbind can leave a socket attached.
        if connection.socket is not None:
            with suppress(OSError):
                connection.socket.close()


def ldap_failure_kind(exc):
    # ldap3 may wrap certificate errors in a socket exception or aggregate their text.
    if isinstance(exc, (ssl.SSLCertVerificationError, LDAPCertificateError, LDAPSSLConfigurationError)):
        return "TLS certificate validation or trust configuration"
    message = str(exc).lower()
    if ("certificate_verify_failed" in message or "certificate verify failed" in message
            or ("certificate" in message and "doesn't match" in message)):
        return "TLS certificate validation or trust configuration"
    return "connection or LDAP operation"


def direct_username(username):
    local, separator, suffix = username.strip().lower().partition("@")
    if not re.fullmatch(r"[a-z0-9._-]{1,128}", local):
        return None
    if separator and (not suffix or "@" in suffix or suffix not in ldap_email_domains()):
        return None
    return local


@dataclass(frozen=True)
class AuthenticatedUser:
    username: str
    display_name: str | None
    email: str | None
    directory_dn: str | None = None


def directory_attribute(entry, name):
    if entry and name in entry:
        value = entry[name].value
        if isinstance(value, str) and value.strip():
            return value
    return None


def find_directory_user(connection, base_dn, username):
    attribute = ldap_username_attribute()
    try:
        connection.search(base_dn, f"({attribute}={escape_filter_chars(username)})",
                          attributes=["mail", "displayName"], size_limit=2, time_limit=6)
    except LDAPSizeLimitExceededResult:
        return None
    return connection.entries[0] if len(connection.entries) == 1 else None


def direct_profile(connection, username):
    try:
        base_dn = os.getenv("LDAP_BASE_DN")
        if not base_dn:
            connection.search("", "(objectClass=*)", search_scope=BASE,
                              attributes=["defaultNamingContext"], time_limit=6)
            if connection.entries:
                base_dn = directory_attribute(connection.entries[0], "defaultNamingContext")
        return find_directory_user(connection, base_dn, username) if base_dn else None
    except (LDAPInsufficientAccessRightsResult, LDAPNoSuchObjectResult):
        return None


def authenticated_profile(username, entry, fallback_name=None):
    return AuthenticatedUser(username, directory_attribute(entry, "displayName") or fallback_name,
                             directory_attribute(entry, "mail"), entry.entry_dn if entry is not None else None)


def authenticate(username, password):
    username = username.strip().lower()
    if not username or not password:
        return None
    if home_auth():
        account = HOME_ACCOUNTS.get(username)
        if os.getenv("APP_ENV") == "development" and account:
            name, key = account
            configured = os.getenv(key, "")
            if configured and configured != "CHANGE_ME" and secrets.compare_digest(password.encode(), configured.encode()):
                return AuthenticatedUser(username, name, f"{username}@example.test")
        return None
    if username in HOME_ACCOUNTS:
        return None
    if enabled("DEV_AUTH") and os.getenv("APP_ENV") == "development":
        if secrets.compare_digest(password, os.getenv("DEV_PASSWORD", "")):
            return AuthenticatedUser(username, username.replace(".", " ").title(), f"{username}@example.test")
        return None

    direct = ldap_bind_mode() == "direct"
    if direct:
        username = direct_username(username)
        if not username or username in HOME_ACCOUNTS:
            return None
    try:
        server, starttls = ldap_server()
        if direct:
            identity = f"{os.environ['LDAP_DOMAIN']}\\{username}"
        else:
            with ldap_connection(server, starttls, os.environ["LDAP_BIND_DN"], os.environ["LDAP_BIND_PASSWORD"]) as lookup:
                entry = find_directory_user(lookup, os.environ["LDAP_BASE_DN"], username)
                if entry is None:
                    return None
                identity = entry.entry_dn
            server, starttls = ldap_server()

        try:
            with ldap_connection(server, starttls, identity, password) as connection:
                if direct:
                    entry = direct_profile(connection, username)
                return authenticated_profile(username, entry, fallback_name=None if direct else username)
        except LDAPInvalidCredentialsResult:
            return None
    except (LDAPException, OSError) as exc:
        log.warning("LDAP %s failed (%s)", ldap_failure_kind(exc), type(exc).__name__)
        raise HTTPException(503, "Directory service unavailable") from None


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def session_token_hash(token):
    # Home sessions must never authenticate an LDAP deployment using the same database.
    return token_hash(f"home:{token}" if home_auth() else token)


def limit_login(db, address):
    key = token_hash(address)
    if db.bind.dialect.name == "postgresql":
        from sqlalchemy import text
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": key})
    current = int(time.time())
    row = db.get(LoginAttempt, key)
    if row is None:
        db.add(LoginAttempt(key=key, count=1, expires=current + 300))
    elif row.expires <= current:
        row.count, row.expires = 1, current + 300
    elif row.count >= 15:
        raise HTTPException(429, "Too many login attempts. Try again shortly.")
    else:
        row.count += 1
    db.commit()


def session(request: Request, db=Depends(database)):
    token = request.cookies.get("tracker_session")
    record = db.get(SessionRecord, session_token_hash(token)) if token else None
    if not record or record.expires <= int(time.time()):
        raise HTTPException(401, "Please sign in")
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        supplied = request.headers.get("X-CSRF-Token", "")
        if not secrets.compare_digest(record.csrf, supplied):
            raise HTTPException(403, "Invalid CSRF token")
        lock_writes(db)
    return record


def user(record=Depends(session), db=Depends(database)):
    return db.get(Person, record.person_id)


def admin(person=Depends(user)):
    if not person.admin:
        raise HTTPException(403, "Administrator privileges required")
    return person
