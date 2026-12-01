import logging
import ssl
from types import SimpleNamespace
from unittest.mock import MagicMock, call

import pytest
from ldap3 import BASE
from ldap3.core.exceptions import (
    LDAPInsufficientAccessRightsResult, LDAPInvalidCredentialsResult, LDAPSocketOpenError,
)

from tracker import auth, diagnostics
from tracker.db import Session
from tracker.manage import bootstrap


class DirectoryEntry(dict):
    def __init__(self, dn, **attributes):
        super().__init__((key, SimpleNamespace(value=value)) for key, value in attributes.items())
        self.entry_dn = dn


@pytest.fixture
def directory(monkeypatch):
    monkeypatch.delenv("AUTH_MODE", raising=False)
    monkeypatch.setenv("DEV_AUTH", "0")
    monkeypatch.setenv("LDAP_URL", "ldaps://carbon.example.test:636")
    monkeypatch.setenv("LDAP_BIND_MODE", "direct")
    monkeypatch.setenv("LDAP_DOMAIN", "src")
    monkeypatch.setenv("LDAP_EMAIL_DOMAINS", "corp.example, EXAMPLE.TEST")
    for name in ("LDAP_BASE_DN", "LDAP_BIND_DN", "LDAP_BIND_PASSWORD", "LDAP_CA_FILE",
                 "LDAP_STARTTLS", "LDAP_USERNAME_ATTRIBUTE"):
        monkeypatch.delenv(name, raising=False)
    connection = MagicMock()
    factory = MagicMock(return_value=connection)
    monkeypatch.setattr(auth, "Connection", factory)
    return factory, connection


def test_direct_bind_and_profile(directory, monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    auth.validate_config()
    factory, connection = directory
    root = DirectoryEntry("", defaultNamingContext="dc=corp,dc=example")
    entry = DirectoryEntry("cn=Jane Doe,dc=corp,dc=example", displayName="Jane Doe", mail="jane@corp.example")
    searches = iter(([root], [entry]))

    def set_entries(*args, **kwargs):
        connection.entries = next(searches)

    connection.search.side_effect = set_entries
    assert auth.authenticate(" Jane.Doe@EXAMPLE.TEST ", " password ") == auth.AuthenticatedUser(
        "jane.doe", "Jane Doe", "jane@corp.example", entry.entry_dn,
    )
    server, identity, password = factory.call_args.args
    assert (identity, password) == ("src\\jane.doe", " password ")
    assert server.ssl and server.port == 636 and server.tls.validate == ssl.CERT_REQUIRED
    assert server.connect_timeout == 6
    assert factory.call_args.kwargs == dict(receive_timeout=8, raise_exceptions=True, auto_referrals=False)
    assert connection.method_calls[:4] == [
        call.open(read_server_info=False),
        call.bind(read_server_info=False),
        call.search("", "(objectClass=*)", search_scope=BASE, attributes=["defaultNamingContext"], time_limit=6),
        call.search("dc=corp,dc=example", "(sAMAccountName=jane.doe)",
                    attributes=["mail", "displayName"], size_limit=2, time_limit=6),
    ]
    connection.unbind.assert_called_once()


@pytest.mark.parametrize(("username", "password"), [
    ("", "password"),
    ("jane", ""),
    ("jane@other.example", "password"),
    ("jane@corp.example@example.test", "password"),
    ("jane@", "password"),
    ("src\\jane", "password"),
])
def test_direct_rejects_invalid_input_before_binding(directory, username, password):
    assert auth.authenticate(username, password) is None
    directory[0].assert_not_called()


def test_direct_login_reuses_roles_and_keeps_directory_profile(client, directory, monkeypatch):
    _, connection = directory
    monkeypatch.setenv("LDAP_BASE_DN", "dc=corp,dc=example")
    connection.entries = [DirectoryEntry("cn=Jane,dc=corp,dc=example", displayName="Jane Doe", mail="jane@corp.example")]
    first = client.post("/api/auth/login", json={"username": "Jane", "password": "synthetic"})
    assert first.status_code == 200
    with Session() as db:
        bootstrap(db, "jane")
    connection.search.side_effect = LDAPInsufficientAccessRightsResult()
    second = client.post("/api/auth/login", json={"username": "JANE@CORP.EXAMPLE", "password": "synthetic"})
    assert second.status_code == 200
    first_person, second_person = first.json(), second.json()
    for field in ("id", "username", "display_name", "email"):
        assert second_person[field] == first_person[field]
    assert second_person["admin"]
    assert second_person["csrf"] != first_person["csrf"]
    assert client.get("/api/auth/me").json()["id"] == first_person["id"]


def test_direct_login_without_profile(client, directory, monkeypatch):
    _, connection = directory
    monkeypatch.setenv("LDAP_BASE_DN", "dc=corp,dc=example")
    connection.entries = []
    result = client.post("/api/auth/login", json={"username": "Jane", "password": "synthetic"})
    assert result.status_code == 200
    assert result.json()["display_name"] == "jane"
    assert result.json()["email"] is None


@pytest.mark.parametrize(("error", "status", "log_message"), [
    (LDAPInvalidCredentialsResult(), 401, "Directory login rejected"),
    (LDAPSocketOpenError("synthetic private details"), 503, "connection or LDAP operation"),
    (LDAPSocketOpenError("CERTIFICATE_VERIFY_FAILED synthetic private details"), 503, "TLS certificate validation"),
])
def test_direct_error_classification(client, directory, caplog, error, status, log_message):
    caplog.set_level(logging.INFO, logger="tracker")
    _, connection = directory
    operation = connection.bind if status == 401 else connection.open
    operation.side_effect = error
    result = client.post("/api/auth/login", json={"username": "jane", "password": "synthetic private details"})
    assert result.status_code == status
    assert result.json()["detail"] == (
        "Invalid username or password" if status == 401 else "Directory service unavailable"
    )
    assert log_message in caplog.text
    assert "synthetic private details" not in caplog.text + result.text
    connection.unbind.assert_called_once()


def configure_search(monkeypatch):
    monkeypatch.delenv("LDAP_BIND_MODE")
    monkeypatch.setenv("LDAP_BASE_DN", "dc=corp,dc=example")
    monkeypatch.setenv("LDAP_BIND_DN", "cn=lookup")
    monkeypatch.setenv("LDAP_BIND_PASSWORD", "lookup")


def test_search_mode_uses_escaped_filter_and_binds_as_user(directory, monkeypatch):
    configure_search(monkeypatch)
    monkeypatch.setenv("APP_ENV", "production")
    auth.validate_config()
    factory, lookup = directory
    user_bind = MagicMock()
    factory.side_effect = [lookup, user_bind]
    entry = DirectoryEntry("cn=Jane,dc=corp,dc=example", displayName="Jane Doe", mail="jane@corp.example")
    lookup.entries = [entry]

    assert auth.authenticate("x*)(uid=*)", "user-password") == auth.AuthenticatedUser(
        "x*)(uid=*)", "Jane Doe", "jane@corp.example", entry.entry_dn,
    )
    assert "\\2a" in lookup.search.call_args.args[1]
    assert [args.args[1:] for args in factory.call_args_list] == [
        ("cn=lookup", "lookup"), (entry.entry_dn, "user-password"),
    ]
    lookup.unbind.assert_called_once()
    user_bind.unbind.assert_called_once()


def test_search_mode_service_bind_failure_is_unavailable(client, directory, monkeypatch):
    configure_search(monkeypatch)
    _, lookup = directory
    lookup.bind.side_effect = LDAPInvalidCredentialsResult()
    result = client.post("/api/auth/login", json={"username": "jane", "password": "synthetic"})
    assert result.status_code == 503
    lookup.unbind.assert_called_once()


def test_starttls_failure_prevents_user_bind(directory, monkeypatch):
    monkeypatch.setenv("LDAP_URL", "ldap://carbon.example.test:389")
    monkeypatch.setenv("LDAP_STARTTLS", "true")
    factory, connection = directory
    connection.start_tls.return_value = False
    with pytest.raises(auth.HTTPException) as failure:
        auth.authenticate("jane", "synthetic")
    assert failure.value.status_code == 503
    assert not factory.call_args.args[0].ssl
    connection.start_tls.assert_called_once_with(read_server_info=False)
    connection.bind.assert_not_called()
    connection.unbind.assert_called_once()


def test_production_disallows_plain_ldap_dev_auth_and_unknown_mode(directory, monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("DEV_AUTH", "1")
    with pytest.raises(RuntimeError, match="disabled"):
        auth.validate_config()
    monkeypatch.setenv("DEV_AUTH", "0")
    monkeypatch.setenv("LDAP_URL", "ldap://carbon.example.test:389")
    with pytest.raises(RuntimeError, match="LDAPS or StartTLS"):
        auth.validate_config()
    monkeypatch.setenv("LDAP_BIND_MODE", "unknown")
    with pytest.raises(RuntimeError, match="LDAP_BIND_MODE"):
        auth.validate_config()


@pytest.mark.parametrize("mode", ["direct", "search"])
def test_ldap_diagnostics(directory, monkeypatch, capsys, mode):
    factory, connection = directory
    if mode == "search":
        configure_search(monkeypatch)
    else:
        monkeypatch.setenv("LDAP_URL", "ldap://carbon.example.test")
        monkeypatch.setenv("LDAP_STARTTLS", "1")

    diagnostics.check_ldap()

    connection.open.assert_called_once()
    connection.unbind.assert_called_once()
    if mode == "direct":
        assert factory.call_args.args[1:] == (None, None)
        connection.start_tls.assert_called_once()
        connection.bind.assert_not_called()
        assert "encrypted LDAP transport" in capsys.readouterr().out
    else:
        assert factory.call_args.args[1:] == ("cn=lookup", "lookup")
        connection.bind.assert_called_once()
        assert "encrypted LDAP service account bind" in capsys.readouterr().out
