"""Add program status and preserve known program creators."""

from alembic import op
import sqlalchemy as sa

revision = "c395ef2c84b1"
down_revision = "b738fe62d413"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("programs", sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.execute("ALTER TABLE programs ADD COLUMN created_by INTEGER REFERENCES people(id)")
    op.execute("""
        UPDATE programs SET created_by = (
            SELECT actor_id FROM audit_events
            WHERE entity = 'program' AND entity_id = programs.id AND action = 'create' AND field = 'name'
            ORDER BY id LIMIT 1
        )
    """)


def downgrade():
    op.drop_column("programs", "created_by")
    op.drop_column("programs", "active")
