# The image that backs SiteGore up: scripts/backup and the programs it uses. See docs/backups.md.
# Its pg_dump must be at least as new as the PostgreSQL server.
FROM alpine:3.23@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2
RUN apk add --no-cache bash ca-certificates postgresql18-client restic rclone
# A new volume mounted here takes over this folder's owner, the CMS's user, also when a restore comes
# before the CMS's first start.
RUN install -d -o 65532 -g 65532 /app/media
COPY scripts/backup /usr/local/bin/backup
ENTRYPOINT ["backup"]
CMD ["daily"]
