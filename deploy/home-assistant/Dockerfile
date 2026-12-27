# VinylKrate for Home Assistant: the published image plus a start script.
# Home Assistant builds this on install and passes the version in config.yaml
# as BUILD_VERSION. No RUN steps, so there is nothing to compile.
#
# This folder comes from main, so it can be newer than the image under it
# (before a release, or after restoring an old backup): keep run.mjs working
# with older images. Installed apps only get a change here with a release, so
# commit it as fix: or feat:.
ARG BUILD_VERSION
FROM ghcr.io/erwstout/vinyl-krate:${BUILD_VERSION}

ENV VINYLKRATE_DATA_DIR=/data/vinylkrate \
    VINYLKRATE_HOME_ASSISTANT=1

COPY run.mjs /app/run.mjs

# Home Assistant's /data belongs to root. run.mjs hands VinylKrate its own folder in
# there, then switches to the node user before it starts VinylKrate.
USER root
CMD ["node", "/app/run.mjs"]
