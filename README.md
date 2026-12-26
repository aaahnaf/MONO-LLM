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
Click the monitor icon, load a model, then press **/** in any app and type a task. **Esc** stops it. Turn the icon off to get the / key back. If it gets stuck it reads all the text on screen, tries something different, and stops with the reason after two tries. Plain web commands run instantly without the model, such as "go to hugging face", "search llama on hugging face" or "open youtube in firefox". Adapted from the ideas in Freefall (MIT).

## Models from Hugging Face
Click the download arrow, search, pick a quant, Download, then Load. Public models only.

## Voice
Click the mic and speak. It stops when you pause; click again to stop it yourself. Offline after installing. English, German, French, Spanish, Italian, Dutch and Polish.
