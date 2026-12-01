FROM python:3.13-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc libpq-dev libffi-dev libxml2-dev libxslt1-dev libjpeg-dev zlib1g-dev \
    libtiff-dev libfreetype6-dev liblcms2-dev libwebp-dev fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN pip install pipenv==2024.4.1
COPY Pipfile Pipfile.lock ./
RUN pipenv sync --system
COPY . .
RUN useradd --create-home --uid 10001 tokrize && mkdir /state && chown tokrize /state
USER tokrize
ENTRYPOINT ["sh", "deploy/production/entrypoint.sh"]
CMD ["gunicorn", "app:app", "--bind=0.0.0.0:8000", "--workers=2", "--timeout=60", "--max-requests=1000", "--max-requests-jitter=100"]
