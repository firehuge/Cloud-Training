# syntax=docker/dockerfile:1
# Everything the web app needs, with exact versions, so trainees need nothing but a browser.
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

FROM node:24-bookworm-slim AS web
ENV NODE_ENV=production PORT=8088 DATA_DIR=/data TF_CLI_CONFIG_FILE=/srv/packet-tracer/terraform/terraform.rc PATH=/opt/aws-bin:$PATH
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates groff-base tini && rm -rf /var/lib/apt/lists/*
COPY --from=tools /opt/aws-cli /opt/aws-cli
RUN mkdir -p /opt/aws-bin && ln -s /opt/aws-cli/v2/current/bin/aws /opt/aws-bin/aws
COPY --from=tools /opt/terraform-providers /opt/terraform-providers
COPY --from=terraform /bin/terraform /usr/local/bin/terraform
WORKDIR /srv/packet-tracer
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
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
