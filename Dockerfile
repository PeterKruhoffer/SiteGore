# One image holds both programs: the CMS runs by default, and the example site runs with the
# command `site`. Compose and Railway build it once per service from this file.

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS build
# Blood compiles through Clang and links with lld. The compiler itself needs an x86-64 CPU with
# AVX2 (Intel Haswell, AMD Zen or newer) or arm64, so the machine that builds this image does too.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git clang lld \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY workspace.blood ./
COPY scripts/install-blood scripts/
RUN scripts/install-blood
ENV PATH=/root/.blood/bin:$PATH
# Fetch the locked packages in their own layer, which a change to the code alone reuses.
COPY package.lock ./
COPY kit/package.blood kit/
COPY cms/package.blood cms/
COPY site/package.blood site/
COPY webp/package.blood webp/
# A copy of Blood's pkg/http with a larger request head limit; see vendor/http/PATCHES.md.
COPY vendor/ vendor/
RUN blood pkg fetch
COPY kit/ kit/
COPY cms/ cms/
COPY site/ site/
COPY webp/ webp/
# Blood builds for x86-64-v3 (AVX2) by default, and such a program dies with "illegal
# instruction" on an older CPU. An image is copied to machines nobody checked, such as a
# Railway host or an old server, so it builds for any x86-64. The CMS waits on PostgreSQL far
# more than on the CPU. Pass --build-arg BLOOD_CPU=x86-64-v3 to build for AVX2 again.
ARG BLOOD_CPU=generic
RUN BLOOD_CPU=$BLOOD_CPU blood build sitegore.main -o /out/sitegore \
    && BLOOD_CPU=$BLOOD_CPU blood build site.main -o /out/site \
    && mkdir /out/media

# The programs need only glibc, and the CMS reads CA certificates for HTTPS webhooks; distroless
# has both and no package manager. BusyBox gives the health check a shell and wget.
FROM gcr.io/distroless/base-debian13:nonroot@sha256:90ec1ffea069bc956aefca8e868eaf22db7126950e25fc63913c07a5c518ec75
COPY --from=busybox:1.37-musl@sha256:ab3c17bffe320906cb217e1ef8d840a2c188a4a133b53216f6f10acb6360981d /bin/busybox /bin/busybox
COPY --from=build /out/sitegore /out/site /usr/local/bin/
COPY cms/assets/ /app/assets/
# Where files go with SITEGORE_MEDIA_STORE=file:///app/media. A new volume mounted here takes over
# this folder's owner, so the nonroot user may write to it.
COPY --from=build --chown=65532:65532 /out/media /app/media
COPY site/assets/ /app/site-assets/
ENV PORT=3000 SITEGORE_ASSETS=/app/assets SITE_ASSETS=/app/site-assets
# glibc otherwise keeps the memory of large files for each thread that handled one: after 30 uploads of
# 10 MB, four CMS workers held 650 MB for good. With fixed limits it goes back at once, and they hold 95 MB.
ENV MALLOC_MMAP_THRESHOLD_=1048576 MALLOC_TRIM_THRESHOLD_=1048576
WORKDIR /app
# The nonroot user, uid 65532.
USER nonroot
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
    CMD ["/bin/busybox", "sh", "-c", "busybox wget -q -O /dev/null http://127.0.0.1:$PORT/health"]
CMD ["sitegore"]
