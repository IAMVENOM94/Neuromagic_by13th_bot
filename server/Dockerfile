FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt constraints.txt /app/server/
RUN pip install --no-cache-dir -r server/requirements.txt -c server/constraints.txt
COPY __init__.py app.py provider.py schema.py /app/server/
USER 10001:10001
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "server.app:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-access-log", "--limit-concurrency", "10"]
