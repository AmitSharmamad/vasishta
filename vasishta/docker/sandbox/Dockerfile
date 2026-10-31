# The sandbox image: python with the pinned packages, and a shell with jq, file and unzip.
# It runs once with no network (compose.yaml); a run is one `docker exec` into it.
FROM python:3.14-slim

COPY requirements.txt /sandbox/requirements.txt

RUN apt-get update \
 && apt-get install -y --no-install-recommends jq file unzip \
 && rm -rf /var/lib/apt/lists/* \
 && pip install --no-cache-dir --only-binary=:all: --root-user-action=ignore \
        -r /sandbox/requirements.txt \
 && pip uninstall -y --root-user-action=ignore pip setuptools wheel \
 && rm -rf /var/cache /usr/share/doc /usr/share/man /usr/share/info /root /home /tmp/* /var/tmp/*

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
USER 65534:65534
CMD ["sleep", "infinity"]
