# GGUF Chat
Chat with `.gguf` models using native llama.cpp (Vulkan GPU or CPU).

## Install
Run `GGUF-Chat-Setup.exe`. It is not code-signed: choose **More info > Run anyway**.

## Web and Onion
- **Web** searches DuckDuckGo and reads up to 3 pages. You can also paste a link.
- **Onion** needs Tor Browser open and connected. It searches Ahmia through Tor; you can also paste a .onion link.
- **Activity** shows the model's thinking and the addresses being visited.

## Build
Push to GitHub and run the **Build Windows exe** action.

## Desktop control (Windows)
Click the monitor icon, then press **/** in any app and type a task. By default it uses the loaded local GGUF model. For cloud-powered desktop testing, press **ArrowUp 10 times** in the main app to open the hidden Developer Mode panel, select Groq, enter your API key, and save. The default Groq model is `qwen/qwen3.8-27b`; the key is encrypted with Electron safeStorage on this PC. **Esc** closes the developer panel and stops desktop tasks. Turn the icon off to get the / key back. If it gets stuck it reads all the text on screen, tries something different, and stops with the reason after two tries. Plain web commands run instantly without the model, such as "go to hugging face", "search llama on hugging face" or "open youtube in firefox". Adapted from the ideas in Freefall (MIT).

## Models from Hugging Face
Click the download arrow, search, pick a quant, Download, then Load. Public models only.

## Voice
Click the mic and speak. It stops when you pause; click again to stop it yourself. Offline after installing. English, German, French, Spanish, Italian, Dutch and Polish.

## Hidden Developer Mode
- Press `ArrowUp` ten times (within five seconds) outside text fields to open the panel.
- Choose Local GGUF or Groq API for the desktop agent. Groq is used for desktop mode only; normal chat remains local.
- Set the Groq model ID and reasoning effort. Add your own Groq API key; it is encrypted locally using Electron safeStorage and is never returned to the renderer.
- The simulated tokens/second slider adds artificial response latency based on estimated output tokens. `0` disables it. This is a latency stress test, not a change to real model throughput or token-by-token streaming.
- Press `Esc` to close the panel.
