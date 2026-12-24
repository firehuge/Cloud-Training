# syntax=docker/dockerfile:1
# Everything the web app needs, with exact versions, so trainees need nothing but a browser.
# 1 adds the gcloud CLI and the google provider. docker-compose.gcp.yml sets it.
ARG INSTALL_GCP=0
# 1 adds the OCI CLI and the oracle/oci provider. The Compose files for Oracle Cloud set it.
ARG INSTALL_OCI=0

FROM hashicorp/terraform:1.17.3 AS terraform

FROM node:24-bookworm-slim AS tools
ARG AWS_CLI_VERSION=2.44.8
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl unzip
RUN curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-$(uname -m)-${AWS_CLI_VERSION}.zip" -o /tmp/aws.zip \
  && unzip -q /tmp/aws.zip -d /tmp \
  && /tmp/aws/install -i /opt/aws-cli -b /opt/aws-bin
COPY --from=terraform /bin/terraform /usr/local/bin/terraform
# The providers are stored in the image, so "terraform init" is instant and works offline.
COPY terraform/versions.tf /tmp/providers/
RUN mkdir -p /opt/terraform-providers && cd /tmp/providers \
  && TF_PLUGIN_CACHE_DIR=/opt/terraform-providers terraform init -no-color

# Azure is optional, so its tools are in stages of their own. Only "--target azure" builds them.
FROM tools AS azure-tools
ARG AZURE_CLI_VERSION=2.94.1
RUN apt-get install -y --no-install-recommends gnupg \
  && curl -fsSL https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor -o /usr/share/keyrings/microsoft.gpg \
  && echo "deb [signed-by=/usr/share/keyrings/microsoft.gpg] https://packages.microsoft.com/repos/azure-cli/ bookworm main" > /etc/apt/sources.list.d/azure-cli.list \
  && apt-get update && apt-get install -y --no-install-recommends "azure-cli=${AZURE_CLI_VERSION}-1~bookworm"
# The CLI never uses the async copies of the SDKs or its own tests.
RUN cd /opt/az && find . -type d \( -name aio -path '*/azure/*' -o -name tests -path '*/azure/cli/*' \) -prune -exec rm -rf {} +
COPY terraform/azure/versions.tf /tmp/azure-providers/
RUN mkdir -p /opt/azure-providers && cd /tmp/azure-providers \
  && TF_PLUGIN_CACHE_DIR=/opt/azure-providers terraform init -no-color

# Google Cloud is optional too. It can be added with or without Azure, so it is a set of files instead of a target.
# Docker builds only the stage that is used below: without INSTALL_GCP=1 nothing of this is downloaded.
FROM node:24-bookworm-slim AS gcp-files-0
RUN mkdir /addon

FROM tools AS gcp-files-1
ARG GCLOUD_VERSION=596.0.2
RUN case "$(uname -m)" in \
    x86_64) arch=x86_64 sum=afa23b16c3c9fafd20eaab4b538d945584d8d5696adcd4a4183f0cc878ca974b ;; \
    aarch64) arch=arm sum=30a6304684631dde78e612c28a341bb96428b88a119f988f026e5ed8c4212868; apt-get update; apt-get install -y --no-install-recommends python3 ;; \
    *) echo "There is no gcloud CLI for $(uname -m)." >&2; exit 1 ;; esac \
  && curl -fsSL "https://dl.google.com/dl/cloudsdk/channels/rapid/downloads/google-cloud-cli-${GCLOUD_VERSION}-linux-$arch.tar.gz" -o /tmp/gcloud.tar.gz \
  && echo "$sum  /tmp/gcloud.tar.gz" | sha256sum -c - \
  && mkdir -p /addon/opt/gcloud && tar -xzf /tmp/gcloud.tar.gz -C /addon/opt/gcloud --strip-components=1 --no-same-owner && rm /tmp/gcloud.tar.gz
# The app needs neither bq nor gsutil. The compiled files make each command start faster, because the app cannot write them.
RUN cd /addon/opt/gcloud && rm -rf platform/bq platform/gsutil platform/gsutil_py2 bin/bq bin/gsutil .install/.backup \
  && python="$(ls platform/bundledpythonunix/bin/python3 2>/dev/null || echo python3)" \
  && "$python" -m compileall -q --invalidation-mode unchecked-hash lib/googlecloudsdk/core lib/googlecloudsdk/calliope lib/googlecloudsdk/api_lib lib/googlecloudsdk/command_lib \
    lib/surface/compute lib/surface/storage lib/surface/iam lib/surface/projects lib/surface/secrets lib/surface/dns lib/googlecloudsdk/generated_clients/apis/compute lib/googlecloudsdk/generated_clients/apis/storage || true
COPY terraform/gcp/versions.tf /tmp/gcp-providers/
RUN mkdir -p /addon/opt/terraform-providers && cd /tmp/gcp-providers \
  && TF_PLUGIN_CACHE_DIR=/addon/opt/terraform-providers terraform init -no-color

FROM gcp-files-${INSTALL_GCP} AS gcp-files

# Oracle Cloud is optional in the same way as Google Cloud: a set of files, built only when INSTALL_OCI=1.
FROM node:24-bookworm-slim AS oci-files-0
RUN mkdir /addon

FROM tools AS oci-files-1
ARG OCI_CLI_VERSION=3.99.1
RUN [ "$(uname -m)" = x86_64 ] || { echo "The offline OCI CLI package used here is for x86_64 only, not $(uname -m)." >&2; exit 1; }   && apt-get update && apt-get install -y --no-install-recommends python3 python3-venv   && curl -fsSL "https://github.com/oracle/oci-cli/releases/download/v${OCI_CLI_VERSION}/oci-cli-${OCI_CLI_VERSION}-Ubuntu-22.04-Offline.zip" -o /tmp/oci.zip   && echo "684213872f65ab8ade5fa98543a01abb24207c2e4c7100da3bc60f61016a2d56  /tmp/oci.zip" | sha256sum -c -   && unzip -q /tmp/oci.zip -d /tmp/oci && rm /tmp/oci.zip   && cd /tmp/oci/oci-cli-installation && bash ./install.sh --offline-install --accept-all-defaults --install-dir /addon/opt/oci-cli --exec-dir /tmp/oci-bin   && mkdir -p /addon/opt/oci-bin && printf '#!/bin/sh\nexec /opt/oci-cli/bin/oci "$@"\n' > /addon/opt/oci-bin/oci && chmod 755 /addon/opt/oci-bin/oci   && find /addon/opt/oci-cli/bin -maxdepth 1 -type f -exec sed -i '1s|^#!/addon/opt/oci-cli/|#!/opt/oci-cli/|' {} + && rm -rf /tmp/oci /tmp/oci-bin
COPY terraform/oci/versions.tf /tmp/oci-providers/
RUN mkdir -p /addon/opt/terraform-providers && cd /tmp/oci-providers   && TF_PLUGIN_CACHE_DIR=/addon/opt/terraform-providers terraform init -no-color

FROM oci-files-${INSTALL_OCI} AS oci-files

FROM node:24-bookworm-slim AS web
ENV NODE_ENV=production PORT=8088 DATA_DIR=/data TF_CLI_CONFIG_FILE=/srv/packet-tracer/terraform/terraform.rc PATH=/opt/aws-bin:/opt/gcloud/bin:/opt/oci-bin:$PATH
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates groff-base tini && rm -rf /var/lib/apt/lists/*
COPY --from=tools /opt/aws-cli /opt/aws-cli
RUN mkdir -p /opt/aws-bin && ln -s /opt/aws-cli/v2/current/bin/aws /opt/aws-bin/aws
COPY --from=tools /opt/terraform-providers /opt/terraform-providers
COPY --from=terraform /bin/terraform /usr/local/bin/terraform
WORKDIR /srv/packet-tracer
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
# openssl makes the certificate of the Google Cloud gateway. On x86_64 gcloud brings its own Python.
ARG INSTALL_GCP
RUN if [ "$INSTALL_GCP" = 1 ]; then apt-get update \
  && apt-get install -y --no-install-recommends openssl $([ "$(uname -m)" = x86_64 ] || echo python3) && rm -rf /var/lib/apt/lists/*; fi
COPY --from=gcp-files /addon/ /
ARG INSTALL_OCI
RUN if [ "$INSTALL_OCI" = 1 ]; then apt-get update \
  && apt-get install -y --no-install-recommends openssl python3 && rm -rf /var/lib/apt/lists/*; fi
COPY --from=oci-files /addon/ /
COPY server ./server
COPY public ./public
COPY labs ./labs
COPY terraform ./terraform
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8088
HEALTHCHECK --interval=15s --timeout=4s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:8088/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["tini", "--"]
CMD ["node", "server/index.js"]

# The same web app plus the Azure CLI and the azurerm provider. docker-compose.azure.yml builds this one.
FROM web AS azure
USER root
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY --from=azure-tools /opt/az /opt/az
COPY --from=azure-tools /usr/bin/az /usr/bin/az
COPY --from=azure-tools /opt/azure-providers /opt/terraform-providers
USER node

# Without --target, the build is the AWS-only app.
FROM web
