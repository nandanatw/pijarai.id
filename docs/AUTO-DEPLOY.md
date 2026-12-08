# Auto-deploy (isi kredensial sekali)

Setelah disiapkan, **setiap `git push` ke `main` yang lolos CI otomatis ter-deploy
ke VPS**. Anda hanya mengisi kredensial **sekali** di GitHub Secrets — kredensial
tidak pernah masuk ke kode.

Alur: `git push` → **CI** lulus → **Deploy** SSH ke VPS → `scripts/deploy.sh`.

## 1. Buat SSH key khusus deploy (disarankan)

Di PC (PowerShell), generate key tanpa passphrase:

```powershell
ssh-keygen -t ed25519 -f "$env:USERPROFILE\.ssh\pijarai_deploy" -N '""' -C "pijarai-deploy"
```
> Penting: di PowerShell pakai `-N '""'` (kutip tunggal di luar, ganda di dalam).
> `-N ""` biasa akan error `option requires an argument -- N` karena PowerShell
> membuang argumen kosong.

Ini membuat dua file:
- `~/.ssh/pijarai_deploy` (private — untuk GitHub)
- `~/.ssh/pijarai_deploy.pub` (public — untuk VPS)

## 2. Pasang public key di VPS

```powershell
type "$env:USERPROFILE\.ssh\pijarai_deploy.pub" | ssh root@191.222.34.248 "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys && echo OK"
```

Uji login tanpa password (harus keluar `masuk-ok` tanpa diminta password):

```powershell
ssh -i "$env:USERPROFILE\.ssh\pijarai_deploy" root@191.222.34.248 "echo masuk-ok"
```

## 3. Isi GitHub Secrets

Buka: **https://github.com/nandanatw/pijarai.id/settings/secrets/actions**

Klik **New repository secret** untuk tiap baris:

| Nama secret | Isi | Wajib |
|---|---|---|
| `VPS_HOST` | `191.222.34.248` | ✅ |
| `VPS_USER` | `root` | ✅ |
| `VPS_SSH_KEY` | isi **seluruh** file `~/.ssh/pijarai_deploy` (private key) | ✅ (pilih salah satu) |
| `VPS_PASSWORD` | password SSH VPS | ✅ (alternatif VPS_SSH_KEY) |
| `VPS_PORT` | `22` | opsional |
| `VPS_DEPLOY_PATH` | `/root/pijarai.id` | opsional (default ini) |

> Pilih **salah satu**: `VPS_SSH_KEY` (lebih aman, tanpa password) **atau**
> `VPS_PASSWORD`. Kalau pakai password, server harus mengizinkan
> `PasswordAuthentication yes` dan `sshpass` dipasang otomatis oleh workflow.

Cara menyalin isi private key (PowerShell):
```powershell
Get-Content $env:USERPROFILE\.ssh\pijarai_deploy -Raw
```
Copy seluruh output (mulai `-----BEGIN ...` sampai `-----END ...`) ke nilai `VPS_SSH_KEY`.

## 4. Siapkan checkout di VPS (sekali)

Di VPS (SSH): pastikan repo sudah ada, di branch `main`, dan bersih:

```bash
cd /root/pijarai.id
git checkout main
git pull
bash scripts/init-env.sh     # hanya jika .env belum ada
```

## 5. Selesai — uji

Push apa saja ke `main`. Buka tab **Actions** di GitHub → workflow **Deploy**
harus jalan setelah **CI** selesai. Deploy = build + migrate + seed + restart.

Kalau ingin deploy manual kapan saja: tab Actions → **Deploy** → **Run workflow**.

## Catatan

- **Migrasi DB** otomatis jalan (`prisma migrate deploy`) setiap deploy.
- Kalau deploy gagal di tengah, VPS tetap pada commit lama (skrip menolak rewind
  history); perbaiki, push lagi.
- `.env` di VPS **tidak** ikut ter-push (di-gitignore) — aman.
- Untuk mematikan auto-deploy sementara: Actions → Deploy → **Disable workflow**.
