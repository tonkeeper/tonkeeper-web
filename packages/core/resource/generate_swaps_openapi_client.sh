#!/bin/sh
set -eu

# SWAPS_SPEC_FILE is a path inside packages/core, which the container mounts at /local.
if [ -n "${SWAPS_SPEC_FILE:-}" ]; then
    SPEC="/local/${SWAPS_SPEC_FILE}"
else
    if [ -z "${GITHUB_TOKEN:-}" ]; then
        echo "error: GITHUB_TOKEN env var is required (pass it via 'docker run -e GITHUB_TOKEN')" >&2
        exit 1
    fi
    BRANCH="${SWAPS_BACKEND_BRANCH:-main}"
    SPEC="https://raw.githubusercontent.com/tonkeeper/swaps_backend_go/refs/heads/${BRANCH}/swagger.yaml?token=${GITHUB_TOKEN}"
fi

exec /usr/local/bin/docker-entrypoint.sh generate \
    -i "${SPEC}" \
    -g typescript-fetch \
    -o /local/src/swapsApiGenerated \
    -p supportsES6=true,withInterfaces=true,withoutRuntimeChecks=true \
    --global-property apis,models,supportingFiles,apiDocs=false,modelDocs=false \
    --openapi-normalizer KEEP_ONLY_FIRST_TAG_IN_OPERATION=true
