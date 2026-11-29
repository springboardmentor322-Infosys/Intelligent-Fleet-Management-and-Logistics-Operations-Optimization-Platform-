# Reads backend/.env (if python-dotenv is installed) so settings and secrets can live outside the code.
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass
