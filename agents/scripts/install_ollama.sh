#!/usr/bin/env bash
# Install a pinned Ollama release on a GitHub runner, start it on loopback and pull pinned models.
# Usage: install_ollama.sh <folder> <model>...
set -euo pipefail

version=v0.40.22
checksum=6145ff43ff5238ad5ff4ddec271f45ab87e6f068dd6be8c288b95417e78c4bc2
folder=$1
shift

mkdir -p "$folder"
archive="$folder/ollama.tar.zst"
curl -fsSL --retry 3 -o "$archive" \
  "https://github.com/ollama/ollama/releases/download/$version/ollama-linux-amd64.tar.zst"
echo "$checksum  $archive" | sha256sum --check
# The runner has no GPU, so the large GPU libraries are left out.
tar --zstd -xf "$archive" -C "$folder" --exclude='*cuda*' --exclude='*vulkan*'
rm "$archive"

export OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 OLLAMA_NUM_PARALLEL=1
nohup "$folder/bin/ollama" serve > "$folder/server.log" 2>&1 &
for _ in $(seq 60); do
  curl -fsS "http://$OLLAMA_HOST/api/version" && break
  sleep 1
done
for model in "$@"; do
  "$folder/bin/ollama" pull "$model" > /dev/null 2>&1 || "$folder/bin/ollama" pull "$model"
done
"$folder/bin/ollama" list
