# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS web
COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
RUN ONNXRUNTIME_NODE_INSTALL=skip npm ci --include=dev --no-audit --no-fund
COPY . .
ARG LOGO_ALLOWED_HOSTS
ARG PRODUCT_IMAGE_ALLOWED_HOSTS
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund \
    && rm -rf client/.next/cache

FROM base AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates libgomp1 libstdc++6 python3 && rm -rf /var/lib/apt/lists/*
ENV UMMUKULSU_VENV=/opt/ummukulsu

FROM runtime AS dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl python3-venv && rm -rf /var/lib/apt/lists/*
COPY scripts/railway-brain.sh ./scripts/
COPY brain/requirements.txt brain/training-requirements.txt ./brain/
RUN sh scripts/railway-brain.sh install

# Keep the checkpoint independent of application and training source changes.
FROM dependencies AS weights
COPY brain/__init__.py brain/prepare.py ./brain/
RUN sh scripts/railway-brain.sh weights

FROM weights AS solar
COPY brain/model.py brain/experts.py brain/skills.py brain/vocabulary.py \
     brain/dialogue.py brain/adapter.py brain/adapter_evaluation.py brain/evaluate.py \
     brain/train_adapter.py brain/solar_math.py brain/train_policy.py \
     brain/knowledge.py brain/train_knowledge.py ./brain/
COPY brain/data/ ./brain/data/
RUN sh scripts/railway-brain.sh train

# Only provision optional audio models for services that explicitly enable them.
FROM dependencies AS voice
COPY package.json ./
COPY shared/chat-languages.js ./shared/
COPY server/sia/speech-models.js server/sia/speech-models.json ./server/sia/
COPY server/scripts/download-voice.mjs server/scripts/whisper.py ./server/scripts/
ARG SIA_VOICE_ENABLED
ARG SIA_VOICE_DOWNLOAD
ARG SIA_WHISPER_ENABLED
RUN sh scripts/railway-brain.sh voice

# Publish the private download without the training cache. Normalize its mode
# before copying it so the final image carries only one checkpoint layer.
FROM weights AS checkpoint
RUN rm -rf .brain-cache/translation-source \
    && chmod 0755 .brain-cache .brain-cache/en-ml \
    && chmod 0644 .brain-cache/*.gguf .brain-cache/en-ml/*

FROM runtime AS production
ENV NODE_ENV=production SERVER_URL=http://127.0.0.1:3001 \
    PATH="/opt/ummukulsu/bin:${PATH}" UMMUKULSU_PYTHON=/opt/ummukulsu/bin/python \
    UMMUKULSU_LOCAL_LLM=true SIA_PROVIDER=ummukulsu SIA_TIMEOUT_MS=25000
COPY --from=dependencies /opt/ummukulsu /opt/ummukulsu
COPY --from=checkpoint /app/.brain-cache/ ./.brain-cache/
COPY brain/ ./brain/
COPY --from=solar /app/brain/*.npz ./brain/
# Railway rejects bind mounts. Keep both directories searchable by USER node.
RUN chmod 0755 .brain-cache brain && chmod 0644 brain/*.npz
COPY server/sia/brain.js server/sia/ummukulsu.js ./server/sia/
COPY scripts/verify-railway-brain.mjs ./scripts/
COPY package.json package-lock.json ./
USER node
RUN node scripts/verify-railway-brain.mjs
COPY --from=voice /app/.voice-cache/ ./.voice-cache/
COPY --from=web /app/node_modules ./node_modules
COPY --from=web --chown=node:node /app/client ./client
COPY --from=web /app/server ./server
COPY --from=web /app/shared ./shared
COPY --from=web /app/scripts ./scripts
CMD ["npm", "start"]
