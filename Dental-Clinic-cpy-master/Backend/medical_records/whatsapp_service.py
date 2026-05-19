"""
WhatsApp prescription approval service using Twilio Sandbox.

Setup (one-time, free):
1. Sign up at https://www.twilio.com (free trial)
2. Go to Messaging > Try it out > Send a WhatsApp message
3. Follow sandbox join instructions (send "join <word>" to +1 415 523 8886)
4. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM in settings.py

The sandbox works for demo/test numbers that have joined it.
"""
import logging
from django.conf import settings

logger = logging.getLogger(__name__)


def send_whatsapp_approval(phone_number: str, patient_name: str, approval_url: str) -> dict:
    """
    Send a WhatsApp message with the prescription approval link.

    Args:
        phone_number: Patient's phone number (e.g. "+966501234567")
        patient_name: Patient's name for personalisation
        approval_url: Full URL to the approval page

    Returns:
        dict with keys: success (bool), message_sid or error (str)
    """
    account_sid = getattr(settings, "TWILIO_ACCOUNT_SID", "")
    auth_token = getattr(settings, "TWILIO_AUTH_TOKEN", "")
    from_number = getattr(settings, "TWILIO_WHATSAPP_FROM", "whatsapp:+14155238886")

    if not account_sid or not auth_token:
        logger.warning(
            "Twilio credentials not configured. "
            "Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN in settings.py. "
            "Approval URL: %s",
            approval_url,
        )
        return {
            "success": False,
            "error": "Twilio not configured — set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN in settings.py",
            "approval_url": approval_url,
        }

    # Normalise phone number to E.164 with whatsapp: prefix
    to_number = _normalise_whatsapp_number(phone_number)
    if not to_number:
        return {"success": False, "error": f"Invalid phone number: {phone_number}"}

    message_body = (
        f"Hello {patient_name},\n\n"
        f"Your doctor has issued a new prescription for you.\n\n"
        f"Please review and approve it here:\n{approval_url}\n\n"
        f"You can also select your preferred pharmacy on that page.\n\n"
        f"— Dental Clinic"
    )

    try:
        from twilio.rest import Client  # imported lazily so missing twilio doesn't crash startup

        client = Client(account_sid, auth_token)
        message = client.messages.create(
            body=message_body,
            from_=from_number,
            to=to_number,
        )
        logger.info("WhatsApp message sent. SID: %s  To: %s", message.sid, to_number)
        return {"success": True, "message_sid": message.sid}

    except ImportError:
        logger.error("twilio package not installed. Run: pip install twilio")
        return {
            "success": False,
            "error": "twilio package not installed — run: pip install twilio",
            "approval_url": approval_url,
        }
    except Exception as exc:
        logger.error("Twilio error: %s", exc)
        return {"success": False, "error": str(exc), "approval_url": approval_url}


def _normalise_whatsapp_number(phone: str) -> str:
    """
    Ensure the number has the whatsapp: prefix and starts with +.
    Accepts formats like: +966501234567, 00966501234567, 0501234567 (Saudi local).
    """
    if not phone:
        return ""

    phone = phone.strip().replace(" ", "").replace("-", "")

    # Strip existing prefix
    if phone.startswith("whatsapp:"):
        phone = phone[len("whatsapp:"):]

    # Convert 00-prefixed international to +
    if phone.startswith("00"):
        phone = "+" + phone[2:]

    # If it doesn't start with + assume it needs one
    if not phone.startswith("+"):
        phone = "+" + phone

    return f"whatsapp:{phone}"
