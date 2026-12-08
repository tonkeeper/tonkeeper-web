#!/bin/sh
# Generates the tk-perps backend client (typescript-fetch) into
# src/perpsApiGenerated.
#
# The OpenAPI spec is vendored at resource/perps-openapi.yml, copied from the
# mobile repo's shared/api/perps.yaml.
set -eu

exec /usr/local/bin/docker-entrypoint.sh generate \
    -i /local/resource/perps-openapi.yml \
    -g typescript-fetch \
    -o /local/src/perpsApiGenerated \
    -p supportsES6=true,withInterfaces=true \
    --global-property apis,models,supportingFiles,apiDocs=false,modelDocs=false \
    --openapi-normalizer KEEP_ONLY_FIRST_TAG_IN_OPERATION=true
