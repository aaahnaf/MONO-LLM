# GGUF Chat
Offline chat for `.gguf` models. GitHub Actions builds the Windows app.

## Get the exe
1. Upload all these files to a new GitHub repository, keeping the folders.
2. Open the **Actions** tab, choose **Build Windows exe**, then **Run workflow** (it also runs on every push).
3. Open the finished run and download **GGUF-Chat-Windows** under Artifacts. Unzip it to get `GGUF-Chat.exe`.

The exe is not code-signed, so Windows may warn you: choose **More info > Run anyway**.
