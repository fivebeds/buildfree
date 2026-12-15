# Builds BuildFree (the API and the web app) into one container image that
# any host that runs Docker can use. It listens on port 8080.
#   docker build -t buildfree .
#   docker run -p 8080:8080 -e DATABASE_URL=... -e Jwt__Key=... buildfree
# See "Going online" in the README for every setting.

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY BuildFree.Api/BuildFree.Api.csproj BuildFree.Api/
RUN dotnet restore BuildFree.Api/BuildFree.Api.csproj
COPY BuildFree.Api/ BuildFree.Api/
RUN dotnet publish BuildFree.Api/BuildFree.Api.csproj --configuration Release --no-restore --output /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
COPY web/ wwwroot/
# The app icons are kept in the repository as text (base64); turn them back into images.
RUN cd wwwroot/icons && for f in *.b64; do base64 -d "$f" > "${f%.b64}" && rm "$f"; done
# Photos go here unless Photos:Storage is S3 or Azure. Mount a volume on /data to keep
# them, or use S3 storage on hosts whose disks are wiped on every deploy.
RUN mkdir -p /data/photos && chown "$APP_UID" /data/photos
# The version this image was built from (GitHub's deploy passes the commit),
# shown by /api/health.
ARG BUILDFREE_VERSION=dev
ENV ASPNETCORE_HTTP_PORTS=8080 \
    Photos__Path=/data/photos \
    BuildFree__Version=$BUILDFREE_VERSION
EXPOSE 8080
# The container starts as root only long enough to hand the photo folder to
# the app's limited user (a host's disk at /data is owned by root), then runs
# the app as that user. See docker-start.sh.
COPY docker-start.sh /usr/local/bin/docker-start.sh
RUN chmod 755 /usr/local/bin/docker-start.sh
ENTRYPOINT ["/usr/local/bin/docker-start.sh"]
