"""Outbound official Mobilic API adapter, separate from the fork's own API."""
from .client import MobilicClient, MobilicError

__all__ = ["MobilicClient", "MobilicError"]
