FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN python -m venv /venv && /venv/bin/pip install --no-cache-dir -r requirements.txt
COPY import_prices.py .
CMD ["/venv/bin/python", "import_prices.py", "/data/mini_morning_brief_sample_data.csv"]
