# The Linux image: Debian with its Xfce desktop, and installed in it, each from its own .deb,
# Vasishta's runtime and the window of one of our own apps, Insurance.
# Build it:  docker build -t vasishta-linux --build-context apps=<the apps folder> -f linux/Dockerfile .
#            The apps folder is the checkout that holds insurance/; it is read, never changed.
# Run it:    docker run --rm --init --env-file <settings> -p 127.0.0.1:6080:6080 vasishta-linux
#            The settings are those of vasishta/.env.example, less the two this file sets.
# See it:    http://localhost:6080/vnc.html?autoconnect=1&resize=remote

# The .deb is made first, on the same Debian it is installed on.
FROM debian:trixie-slim AS package

RUN apt-get update \
 && apt-get install -y python3 \
 && rm -rf /var/lib/apt/lists/*

# The runtime and its Python libraries, installed at the place they will run from: the
# programs in that folder name it in their first line, so it cannot be built elsewhere.
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /usr/local/bin/uv
ENV UV_PROJECT_ENVIRONMENT=/opt/vasishta
WORKDIR /source
COPY vasishta/pyproject.toml vasishta/uv.lock ./
RUN uv sync --no-dev --no-install-project
COPY vasishta/src src
RUN uv sync --no-dev --no-editable

# What the package holds: that folder, the command on the path, and the folder the runtime
# runs in and keeps its files in.
RUN mkdir -p /deb/opt /deb/usr/bin /deb/var/lib/vasishta /deb/DEBIAN \
 && mv /opt/vasishta /deb/opt/vasishta \
 && ln -s /opt/vasishta/bin/vasishta /deb/usr/bin/vasishta

# What Debian is told of the package. Python is held to 3.13, the one the libraries above
# were installed for.
RUN cat > /deb/DEBIAN/control <<EOF
Package: vasishta
Version: $(uv version --short)
Architecture: $(dpkg --print-architecture)
Depends: python3 (>= 3.13), python3 (<< 3.14), postgresql-17, postgresql-17-pgvector
Description: Vasishta's runtime, the agent's program
EOF

# What runs once the package is installed: the database's user and tables, as
# vasishta/compose.yaml makes them from the same two files. It starts the database itself
# and stops it after, which is right in an image's build and wrong on a running machine.
COPY --chmod=755 <<'EOF' /deb/DEBIAN/postinst
#!/bin/sh
set -e
pg_ctlcluster 17 main start
runuser -u postgres -- psql -c "CREATE ROLE vasishta LOGIN SUPERUSER PASSWORD 'vasishta'"
runuser -u postgres -- createdb --owner vasishta vasishta
psql postgresql://vasishta:vasishta@127.0.0.1/vasishta -v ON_ERROR_STOP=1 \
    -f /opt/vasishta/lib/python3.13/site-packages/vasishta/world/init.sql \
    -f /opt/vasishta/lib/python3.13/site-packages/vasishta/agent/init.sql
pg_ctlcluster 17 main stop
EOF

RUN dpkg-deb --build --root-owner-group /deb /vasishta.deb


# Insurance's .deb: its page and its service file as the apps folder holds them, and the
# window program that shows the page. Its server is not in the package.
FROM debian:trixie-slim AS insurance

RUN apt-get update \
 && apt-get install -y jq \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /deb/usr/share/insurance
COPY --from=apps insurance/ui/index.html .
COPY linux/window.py .

# The service file names Insurance's server as the machine that runs it does. From inside
# the image that machine is host.docker.internal, so the package's copy says so.
RUN --mount=from=apps,source=insurance/service/service.json,target=/service.json \
    jq '.config.url = "http://host.docker.internal:4107/" | .auth.allowed_hosts = ["host.docker.internal"]' \
        /service.json > service.json

COPY <<'EOF' /deb/usr/share/applications/insurance.desktop
[Desktop Entry]
Type=Application
Name=Insurance
Exec=python3 /usr/share/insurance/window.py /usr/share/insurance
EOF

# What Debian is told of the package: the window program's own needs are Debian's packages.
RUN --mount=from=apps,source=insurance/manifest.json,target=/manifest.json \
    mkdir /deb/DEBIAN && cat > /deb/DEBIAN/control <<EOF
Package: insurance
Version: $(jq --raw-output .version /manifest.json)
Architecture: all
Depends: python3, python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1
Description: Insurance, one of our own apps, as a native window
EOF

RUN dpkg-deb --build --root-owner-group /deb /insurance.deb


# The image: the desktop, then the two .debs installed in it.
FROM debian:trixie-slim

# The desktop and two of its programs, then what shows it: a display with no screen
# (tigervnc), the page that draws it (novnc) and the socket between them (websockify).
# xinit starts the display and then the desktop on it; dbus-x11 gives the desktop its
# message bus, since no service manager runs in a container.
RUN apt-get update \
 && apt-get install -y xfce4 xfce4-terminal mousepad \
        tigervnc-standalone-server novnc websockify xinit dbus-x11 \
 && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home user

# The runtime, installed as any program is; apt brings the database it depends on.
RUN --mount=from=package,source=/vasishta.deb,target=/vasishta.deb \
    apt-get update \
 && apt-get install -y /vasishta.deb \
 && rm -rf /var/lib/apt/lists/*
ENV VASISHTA_DSN=postgresql://vasishta:vasishta@127.0.0.1/vasishta \
    VASISHTA_PUBLIC_URL=http://localhost:8000

# Insurance, installed the same way; apt brings the window program's needs.
RUN --mount=from=insurance,source=/insurance.deb,target=/insurance.deb \
    apt-get update \
 && apt-get install -y --no-install-recommends /insurance.deb \
 && rm -rf /var/lib/apt/lists/*

# What the container runs: the runtime with its database, then the desktop as its own user,
# who is given none of the runtime's settings. The display takes no password: it listens
# inside the container only, and the page's port is opened to this machine alone by the
# run line above.
COPY --chmod=755 <<'EOF' /usr/local/bin/start
#!/bin/sh
pg_ctlcluster 17 main start
(cd /var/lib/vasishta && vasishta) &
runuser -l user -c 'xinit /usr/bin/startxfce4 -- /usr/bin/Xvnc :1 -geometry 1440x900 -SecurityTypes None -localhost' &
exec runuser -l user -c 'websockify --web /usr/share/novnc 6080 localhost:5901'
EOF

CMD ["start"]
