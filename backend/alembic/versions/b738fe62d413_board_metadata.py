"""Add board metadata and additional functional classifications."""

from alembic import op
import sqlalchemy as sa

revision = "b738fe62d413"
down_revision = "4b67d9a2e5f1"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("boards", sa.Column("board_name", sa.String(128), nullable=True))
    op.add_column("boards", sa.Column("unit_test_procedure_url", sa.Text(), nullable=True))
    op.add_column("boards", sa.Column("export_classification_complete", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.create_table(
        "board_additional_types",
        sa.Column("board_id", sa.Integer(), sa.ForeignKey("boards.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("board_type", sa.String(24), primary_key=True),
    )
    op.create_index("ix_board_additional_types_board_type", "board_additional_types", ["board_type"])


def downgrade():
    db = op.get_bind()
    if (db.execute(sa.text("SELECT 1 FROM board_additional_types LIMIT 1")).first()
            or db.execute(sa.text(
                "SELECT 1 FROM boards WHERE board_name IS NOT NULL OR unit_test_procedure_url IS NOT NULL "
                "OR export_classification_complete LIMIT 1"
            )).first()):
        raise RuntimeError("Downgrade would discard board metadata or additional classifications.")
    op.drop_table("board_additional_types")
    for name in ("export_classification_complete", "unit_test_procedure_url", "board_name"):
        op.drop_column("boards", name)
