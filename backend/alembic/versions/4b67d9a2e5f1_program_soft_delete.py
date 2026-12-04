"""Store program soft-deletion timestamps."""

from alembic import op
import sqlalchemy as sa

revision = "4b67d9a2e5f1"
down_revision = "8e7b42d716fa"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("programs", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_programs_deleted_at", "programs", ["deleted_at"])


def downgrade():
    if op.get_bind().execute(sa.text("SELECT 1 FROM programs WHERE deleted_at IS NOT NULL LIMIT 1")).first():
        raise RuntimeError("Downgrade would restore deleted programs.")
    op.drop_index("ix_programs_deleted_at", table_name="programs")
    op.drop_column("programs", "deleted_at")
