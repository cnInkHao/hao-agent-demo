"""Generic entity routes for 'app_input_states' are intentionally disabled.

All reads and writes go through the owner-checked API in routers/app_workspace.py,
so clients can never list, read or modify another owner's rows directly.
If table generation re-creates this file, replace it with this stub again.
"""
