"""server-side workspace: settings, quotes, decisions and packs

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-02 12:00:00
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0008'
down_revision = '0007'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('app_doc',
        sa.Column('key', sa.String(length=60), nullable=False),
        sa.Column('value', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('version', sa.Integer(), server_default=sa.text('1'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_by', sa.String(length=200), nullable=False),
        sa.PrimaryKeyConstraint('key'),
    )
    op.create_table('user_doc',
        sa.Column('user_id', sa.String(length=100), nullable=False),
        sa.Column('key', sa.String(length=60), nullable=False),
        sa.Column('value', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('user_id', 'key'),
    )
    op.create_table('quote_file',
        sa.Column('id', sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column('file_name', sa.String(length=300), nullable=False),
        sa.Column('sha256', sa.String(length=64), nullable=False),
        sa.Column('size_bytes', sa.Integer(), nullable=False),
        sa.Column('content', sa.LargeBinary(), nullable=False),
        sa.Column('mapping_version', sa.String(length=60), nullable=False),
        sa.Column('accepted', sa.Integer(), nullable=False),
        sa.Column('rejected', sa.Integer(), nullable=False),
        sa.Column('uploaded_by', sa.String(length=200), nullable=False),
        sa.Column('uploaded_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table('decision_state',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('draft', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint('id = 1', name='ck_decision_state_single'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table('issued_pack',
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('issued_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('issued_by', sa.String(length=200), nullable=False),
        sa.Column('reviewed_by', sa.String(length=200), nullable=False),
        sa.Column('data', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.PrimaryKeyConstraint('version'),
    )
    # an uploaded quote file and an issued pack never change: reject UPDATE and DELETE, as for audit events
    op.execute("""
        CREATE FUNCTION frozen_row() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION '% rows are append-only', TG_TABLE_NAME;
        END;
        $$ LANGUAGE plpgsql
    """)
    for table in ('quote_file', 'issued_pack'):
        op.execute(f"""
            CREATE TRIGGER {table}_no_change
            BEFORE UPDATE OR DELETE ON {table}
            FOR EACH ROW EXECUTE FUNCTION frozen_row()
        """)


def downgrade() -> None:
    for table in ('issued_pack', 'quote_file'):
        op.execute(f'DROP TRIGGER {table}_no_change ON {table}')
    op.execute('DROP FUNCTION frozen_row()')
    op.drop_table('issued_pack')
    op.drop_table('decision_state')
    op.drop_table('quote_file')
    op.drop_table('user_doc')
    op.drop_table('app_doc')
