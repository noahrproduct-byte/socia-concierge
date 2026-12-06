#!/bin/zsh
# Sends the "tiktok-direct-post-ux" branch of SOCIA to GitHub (it does not touch main or the live site).
# Double-click to run.
cd "$(dirname "$0")" || exit 1
echo "Sending the TikTok posting-screen fix to GitHub..."
git push -u origin tiktok-direct-post-ux
echo ""
echo "Finished. If the lines above show an error, copy them to Claude. You can close this window."
read -k1 "?Press any key to close."
