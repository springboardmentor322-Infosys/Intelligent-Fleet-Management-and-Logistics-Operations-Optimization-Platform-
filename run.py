#!/usr/bin/env python3
"""
FleetFlow - Milestone 1 Main Entry Point
Runs automated database setup, seeds sample dummy fleet data,
and launches the interactive web application server.
"""
import sys
import os

# Add project root to sys.path
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from backend.app import setup_and_run

if __name__ == "__main__":
    setup_and_run()
