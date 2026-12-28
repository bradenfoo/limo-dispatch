# Limo Dispatch - Online

## Run locally
```bash
pip install -r requirements.txt
python app.py
```
Open http://localhost:5000

## Deploy on Render
1. Push this folder to a GitHub repository
2. On Render → New → Web Service
3. Connect the repo
4. Settings:
   - Runtime: Python
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `python app.py`
5. Create Web Service

Default login:
- Admin: admin / admin123
- Driver: driver1 / driver123
