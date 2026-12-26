# The Linux image: Debian with its Xfce desktop, and installed in it, each from its own .deb,
# Vasishta's runtime and the window of one of our own apps, Insurance.
# Build it:  docker compose -f vasishta/compose.yaml build sandbox
#            docker build -t vasishta-linux --build-context apps=<the apps' packages> -f linux/Dockerfile .
#            The apps' packages are in dist/ of the apps repository: insurance.deb, which its
#            insurance/linux/Dockerfile builds there. They are read, never changed.
# Run it:    docker run --rm --init --env-file <settings> -p 127.0.0.1:6080:6080 \
#                --security-opt seccomp=unconfined --security-opt systempaths=unconfined vasishta-linux
#            The settings are those of vasishta/.env.example, less the two this file sets.
#            The two options let Linux open the sandbox, which Docker forbids in a container.
# See it:    http://localhost:6080/vnc.html?autoconnect=1&resize=remote

# The runtime's .deb is made first, on the same Debian it is installed on: the backend, the
# database and the sandbox in one package, run by a Linux user of their own, vasishta.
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

# What the package holds: that folder, and in it uv, with which the runtime installs a tool
# for its sandbox.
RUN mkdir -p /deb/opt /deb/DEBIAN \
 && mv /opt/vasishta /deb/opt/vasishta \
 && cp /usr/local/bin/uv /deb/opt/vasishta/bin/uv

# The sandbox: the files of its own image, as vasishta/compose.yaml builds it, with the folders
# a run is given. No program in it may start as root, since any user of the machine could start it.
COPY --from=vasishta-sandbox / /deb/opt/vasishta/sandbox
RUN cd /deb/opt/vasishta/sandbox \
 && mkdir files tools protocols out work \
 && find . -perm /6000 -exec chmod a-s {} +

# One run of the agent's code, which Linux itself holds in the sandbox, with bubblewrap: no
# network, no file but those named here, and nothing left once it ends. Its limits are those
# of vasishta/compose.yaml, but the memory is for each program in it, not for all together.
# The settings are cleared before it opens, or the code could read the keys in them. When
# memory runs out, Linux ends a run before any other program (choom).
# The runtime asks for a run as `docker exec -i <sandbox> <command>`, so this goes by the name
# docker, on the runtime's path alone. Anything else asked of docker goes to Docker itself.
COPY --chmod=755 <<'EOF' /deb/opt/vasishta/bin/docker
#!/bin/sh
if [ "$1 $2" != "exec -i" ]; then
    exec /usr/bin/docker "$@"
fi
shift 3
exec env -i choom --adjust 1000 -- bwrap \
    --unshare-all --unshare-user --disable-userns --new-session --die-with-parent \
    --uid 65534 --gid 65534 \
    --ro-bind /opt/vasishta/sandbox / \
    --ro-bind /opt/vasishta/lib/python3.13/site-packages/vasishta/world/protocols /protocols \
    --ro-bind /var/lib/vasishta/backend/files /files \
    --ro-bind /var/lib/vasishta/backend/tools /tools \
    --bind /var/lib/vasishta/backend/out /out \
    --size $((256 * 1024 * 1024)) --tmpfs /work \
    --proc /proc \
    --dev /dev --remount-ro /dev \
    --size $((64 * 1024 * 1024)) --tmpfs /dev/shm \
    prlimit --nproc=64 --data=$((512 * 1024 * 1024)) \
    taskset --cpu-list 0 "$@"
EOF

# The command, for the user vasishta alone: the database is started, then the backend, which
# reaches it through the socket in the database's folder. The two folders are side by side,
# since the backend looks through all of its own for changed code, four times a second.
COPY --chmod=755 <<'EOF' /deb/usr/bin/vasishta
#!/bin/sh
set -e
export HOME=/var/lib/vasishta PATH=/opt/vasishta/bin:$PATH
export PGHOST=$HOME/database VASISHTA_DSN=postgresql:///vasishta
/usr/lib/postgresql/17/bin/pg_ctl start --pgdata $HOME/database
cd $HOME/backend
exec /opt/vasishta/bin/vasishta
EOF

# How a running Linux starts it: by itself and as that user, once /etc/default/vasishta holds
# its settings. It waits for the network, since its first start calls the embedder, and it
# stays up when a run is ended for its memory (OOMPolicy).
COPY <<'EOF' /deb/usr/lib/systemd/system/vasishta.service
[Unit]
Description=Vasishta's runtime
ConditionPathExists=/etc/default/vasishta
Wants=network-online.target
After=network-online.target

[Service]
User=vasishta
EnvironmentFile=/etc/default/vasishta
ExecStart=/usr/bin/vasishta
OOMPolicy=continue

[Install]
WantedBy=multi-user.target
EOF

# What Debian is told of the package. Python is held to 3.13, the one the libraries above
# were installed for.
RUN cat > /deb/DEBIAN/control <<EOF
Package: vasishta
Version: $(uv version --short)
Architecture: $(dpkg --print-architecture)
Depends: python3 (>= 3.13), python3 (<< 3.14), postgresql-17, postgresql-17-pgvector, bubblewrap
Maintainer: Vasishta
Description: Vasishta's runtime, the agent's program
EOF

# What runs once the package is installed: the Linux user is made with a folder closed to every
# other user, and in it the database, its tables from the two files vasishta/compose.yaml makes
# them from. It is reached through a socket in that folder, so it has no password and is not on
# the network. A newer version finds the user and the database, and leaves them as they are.
COPY --chmod=755 <<'EOF' /deb/DEBIAN/postinst
#!/bin/sh
set -e
if ! getent passwd vasishta > /dev/null; then
    useradd --system --home-dir /var/lib/vasishta --shell /usr/sbin/nologin vasishta
fi
install --directory --owner vasishta --group vasishta --mode 700 /var/lib/vasishta
cd /var/lib/vasishta
install --directory --owner vasishta --group vasishta backend backend/files backend/tools backend/out

export PATH=$PATH:/usr/lib/postgresql/17/bin PGHOST=$PWD/database
if [ ! -d database ]; then
    runuser -u vasishta -- initdb --pgdata database --auth peer --locale C.UTF-8 \
        --set listen_addresses= --set unix_socket_directories=$PWD/database
    runuser -u vasishta -- pg_ctl start --pgdata database
    runuser -u vasishta -- createdb vasishta
    runuser -u vasishta -- psql -v ON_ERROR_STOP=1 \
        -f /opt/vasishta/lib/python3.13/site-packages/vasishta/world/init.sql \
        -f /opt/vasishta/lib/python3.13/site-packages/vasishta/agent/init.sql
    runuser -u vasishta -- pg_ctl stop --pgdata database
fi

deb-systemd-helper enable vasishta.service
if [ -d /run/systemd/system ]; then
    systemctl daemon-reload
    systemctl restart vasishta
fi
EOF

# What runs before the package is taken off a running machine. The database is left there.
COPY --chmod=755 <<'EOF' /deb/DEBIAN/prerm
#!/bin/sh
set -e
if [ "$1" = remove ] && [ -d /run/systemd/system ]; then
    systemctl disable --now vasishta
fi
EOF

RUN dpkg-deb --build --root-owner-group /deb /vasishta.deb


# The image: the desktop, then the two .debs installed in it.
FROM debian:trixie-slim

# The desktop, two of its programs and its keychain, where an app saves the user's sign-in
# (gnome-keyring). Then what shows it: a display with no screen (tigervnc), the page that
# draws it (novnc) and the socket between them (websockify).
# xinit starts the display and then the desktop on it; dbus-x11 gives the desktop its
# message bus, since no service manager runs in a container.
RUN apt-get update \
 && apt-get install -y xfce4 xfce4-terminal mousepad gnome-keyring \
        tigervnc-standalone-server novnc websockify xinit dbus-x11 \
 && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home user

# The runtime, installed as any program is; apt brings what it depends on.
RUN --mount=from=package,source=/vasishta.deb,target=/vasishta.deb \
    apt-get update \
 && apt-get install -y /vasishta.deb \
 && rm -rf /var/lib/apt/lists/*
ENV VASISHTA_PUBLIC_URL=http://localhost:8000

# Insurance, installed the same way; apt brings the window program's needs.
RUN --mount=from=apps,source=insurance.deb,target=/insurance.deb \
    apt-get update \
 && apt-get install -y --no-install-recommends /insurance.deb \
 && rm -rf /var/lib/apt/lists/*

# What the container runs: the runtime as the user vasishta, then the desktop as its own user,
# who is given none of the runtime's settings. The display takes no password: it listens
# inside the container only, and the page's port is opened to this machine alone by the
# run line above.
COPY --chmod=755 <<'EOF' /usr/local/bin/start
#!/bin/sh
runuser -u vasishta vasishta &
runuser -l user -c 'xinit /usr/bin/startxfce4 -- /usr/bin/Xvnc :1 -geometry 1440x900 -SecurityTypes None -localhost' &
exec runuser -l user -c 'websockify --web /usr/share/novnc 6080 localhost:5901'
EOF

CMD ["start"]
