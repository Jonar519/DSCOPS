-- Proyectos (carpetas), documentos y su historial. Cada fila pertenece a un workspace.
CREATE TABLE projects (
    workspace_id text        NOT NULL,
    id           text        NOT NULL,
    name         text        NOT NULL,
    created_at   timestamptz NOT NULL,
    updated_at   timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, id)
);

CREATE TABLE documents (
    workspace_id text        NOT NULL,
    id           text        NOT NULL,
    project_id   text        NOT NULL,
    name         text        NOT NULL,
    source       text        NOT NULL,
    created_at   timestamptz NOT NULL,
    updated_at   timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, id),
    FOREIGN KEY (workspace_id, project_id) REFERENCES projects (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX documents_project_idx ON documents (workspace_id, project_id);

CREATE TABLE document_versions (
    workspace_id text        NOT NULL,
    id           text        NOT NULL,
    document_id  text        NOT NULL,
    label        text        NOT NULL,
    source       text        NOT NULL,
    created_at   timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, id),
    FOREIGN KEY (workspace_id, document_id) REFERENCES documents (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX document_versions_document_idx
    ON document_versions (workspace_id, document_id, created_at DESC);
