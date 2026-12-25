"""Keep the original of every imported file in Azure Blob Storage or its free emulator."""

import hashlib
import os
from collections.abc import Mapping
from contextlib import suppress
from typing import Self

from azure.core.exceptions import ResourceExistsError
from azure.storage.blob import ContainerClient, ContentSettings


class FileStore:
    def __init__(self, url: str, account: str, key: str, container: str = "imports") -> None:
        self.container = ContainerClient(
            url,
            container,
            credential={"account_name": account, "account_key": key},
            connection_timeout=5,
            read_timeout=10,
            retry_total=2,
        )

    @classmethod
    def from_env(cls, env: Mapping[str, str] = os.environ) -> Self | None:
        url = env.get("RAFTERLEAF_BLOB_URL")
        if not url:
            return None
        return cls(url, env["RAFTERLEAF_BLOB_ACCOUNT"], env["RAFTERLEAF_BLOB_KEY"])

    def save(self, project_id: str, data: bytes) -> str:
        """The name is the content's own digest, so saving the same file again changes nothing."""
        with suppress(ResourceExistsError):
            self.container.create_container()
        name = f"{project_id}/{hashlib.sha256(data).hexdigest()}"
        # Always a plain download type, never the type the file claims to have.
        plain = ContentSettings(content_type="application/octet-stream")
        with suppress(ResourceExistsError):
            self.container.upload_blob(name, data, overwrite=False, content_settings=plain)
        return name

    def read(self, name: str) -> bytes:
        data = self.container.download_blob(name).readall()
        if hashlib.sha256(data).hexdigest() != name.rpartition("/")[2]:
            raise ValueError("The stored file does not match its name.")
        return data
