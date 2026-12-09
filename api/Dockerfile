# API BI (Go). Build statis, final image non-root. Tanpa rahasia: semua konfigurasi dari environment saat run.
# TODO(pin digest): pin ke digest (`docker image inspect --format '{{index .RepoDigests 0}}'`) setelah tag diverifikasi.
FROM golang:1.25.4-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

FROM alpine:3.21
RUN addgroup -S -g 10001 bi && adduser -S -u 10001 -G bi -H -s /sbin/nologin bi
COPY --from=build /out/server /usr/local/bin/server
USER 10001:10001
ENTRYPOINT ["/usr/local/bin/server"]
