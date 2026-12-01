"""Opt-in, read-only official API probe. Tokens come only from process env."""
import os
import sys
from integrations.mobilic import MobilicClient, MobilicError


def main():
    try:
        client = MobilicClient(
            os.environ.get("MOBILIC_OFFICIAL_CLIENT_ID"),
            os.environ.get("MOBILIC_OFFICIAL_TOKEN"),
            environment=os.environ.get("MOBILIC_OFFICIAL_ENV", "sandbox"),
            token_type=os.environ.get("MOBILIC_OFFICIAL_TOKEN_TYPE", "employment"),
            production_authorized=os.environ.get("MOBILIC_OFFICIAL_PRODUCTION_AUTHORIZED") == "true",
        )
        if not client.me():
            raise MobilicError("identity_missing")
    except (ValueError, MobilicError, KeyError) as error:
        print("Mobilic connection unavailable:", getattr(error, "code", "configuration_or_response_invalid"))
        return 1
    print("Official Mobilic identity read succeeded. No work record was sent.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
