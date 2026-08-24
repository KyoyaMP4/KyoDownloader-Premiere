import os
import sys
import tempfile
import subprocess
import yt_dlp
import re
import traceback
import glob

def progress_hook(d):
    if d['status'] == 'downloading':
        percent = d.get('_percent_str', '').strip()
        percent = re.sub(r'\x1b\[[0-9;]*m', '', percent)
        if percent:
            print(f"PROGRESS:{percent}", flush=True)


def achar_arquivo_baixado(pasta, nome_base, extensoes):
    """
    Tenta achar o arquivo real em disco usando glob,
    pois o yt-dlp pode alterar ligeiramente o nome do título.
    Retorna o caminho completo ou None.
    """
    for ext in extensoes:
        # Tenta pelo nome exato primeiro
        caminho = os.path.join(pasta, nome_base + ext)
        if os.path.exists(caminho):
            return caminho

    # Fallback: pega o arquivo mais recente com a extensão certa na pasta
    for ext in extensoes:
        arquivos = glob.glob(os.path.join(pasta, '*' + ext))
        if arquivos:
            return max(arquivos, key=os.path.getmtime)

    return None


def cortar_com_ffmpeg(caminho_ffmpeg, arquivo_entrada, arquivo_saida, tempo_inicio, tempo_fim):
    """Corta arquivo com ffmpeg. Retorna True se OK."""
    cmd = [
        caminho_ffmpeg,
        '-y',
        '-ss', tempo_inicio,
        '-to', tempo_fim,
        '-i', arquivo_entrada,
        '-c', 'copy',
        arquivo_saida,
    ]
    resultado = subprocess.run(cmd, capture_output=True)
    return resultado.returncode == 0


def main():
    temp_dir      = tempfile.gettempdir()
    comando_path  = os.path.join(temp_dir, 'kyo_comando.txt')
    pronto_path   = os.path.join(temp_dir, 'kyo_pronto.txt')
    erro_path     = os.path.join(temp_dir, 'kyo_erro.txt')

    try:
        if getattr(sys, 'frozen', False):
            motor_dir = os.path.dirname(sys.executable)
        else:
            motor_dir = os.path.dirname(os.path.abspath(__file__))

        caminho_ffmpeg = os.path.join(motor_dir, 'ffmpeg.exe')

        with open(comando_path, 'r', encoding='utf-8') as f:
            linhas = f.read().splitlines()

        url           = linhas[0].strip() if len(linhas) > 0 else ""
        pasta_destino = linhas[1].strip() if len(linhas) > 1 else ""
        formato       = linhas[2].strip() if len(linhas) > 2 else "video"
        tempo_inicio  = linhas[3].strip() if len(linhas) > 3 else ""
        tempo_fim     = linhas[4].strip() if len(linhas) > 4 else ""

        tem_corte = bool(tempo_inicio and tempo_fim)

        # ── CAPTURA O NOME REAL DO ARQUIVO APÓS O DOWNLOAD ──────────────────────
        arquivos_antes = set(os.listdir(pasta_destino))

        # ── MODO ÁUDIO ──────────────────────────────────────────────────────────
        if formato == 'audio':
            ydl_opts = {
                'outtmpl': os.path.join(pasta_destino, '%(title)s.%(ext)s'),
                'quiet': True,
                'noplaylist': True,
                'ffmpeg_location': caminho_ffmpeg,
                'progress_hooks': [progress_hook],
                'format': 'bestaudio/best',
                'postprocessors': [{
                    'key': 'FFmpegExtractAudio',
                    'preferredcodec': 'mp3',
                    'preferredquality': '192',
                }],
                # ── SOLUÇÃO PARA O ERRO 403 (Client Android) ────────────────────
                'extractor_args': {'youtube': ['player_client=android']},
            }

            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                ydl.extract_info(url, download=True)

            # Descobre qual arquivo MP3 foi criado comparando antes/depois
            arquivos_depois = set(os.listdir(pasta_destino))
            novos = [f for f in (arquivos_depois - arquivos_antes) if f.lower().endswith('.mp3')]

            if not novos:
                # Fallback: pega o mp3 mais recente da pasta
                todos_mp3 = [f for f in arquivos_depois if f.lower().endswith('.mp3')]
                novos = sorted(todos_mp3, key=lambda f: os.path.getmtime(os.path.join(pasta_destino, f)), reverse=True)

            if not novos:
                raise FileNotFoundError("Nao foi possivel localizar o arquivo MP3 baixado.")

            nome_arquivo_real = novos[0]
            arquivo_mp3 = os.path.join(pasta_destino, nome_arquivo_real)

            if tem_corte:
                nome_cortado = os.path.splitext(nome_arquivo_real)[0] + '_cortado.mp3'
                arquivo_cortado = os.path.join(pasta_destino, nome_cortado)
                ok = cortar_com_ffmpeg(caminho_ffmpeg, arquivo_mp3, arquivo_cortado, tempo_inicio, tempo_fim)
                if ok and os.path.exists(arquivo_cortado):
                    os.replace(arquivo_cortado, arquivo_mp3)

            nome_arquivo = nome_arquivo_real

        # ── MODO VÍDEO ──────────────────────────────────────────────────────────
        else:
            ydl_opts = {
                'outtmpl': os.path.join(pasta_destino, '%(title)s.%(ext)s'),
                'quiet': True,
                'noplaylist': True,
                'ffmpeg_location': caminho_ffmpeg,
                'progress_hooks': [progress_hook],
                'format': 'bestvideo[ext=mp4][vcodec^=avc1]+bestaudio[ext=m4a]/best[ext=mp4]/best',
                'merge_output_format': 'mp4',
                # ── SOLUÇÃO PARA O ERRO 403 (Client Android) ────────────────────
                'extractor_args': {'youtube': ['player_client=android']},
            }

            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                ydl.extract_info(url, download=True)

            # Descobre qual arquivo MP4 foi criado comparando antes/depois
            arquivos_depois = set(os.listdir(pasta_destino))
            novos = [f for f in (arquivos_depois - arquivos_antes) if f.lower().endswith('.mp4')]

            if not novos:
                todos_mp4 = [f for f in arquivos_depois if f.lower().endswith('.mp4')]
                novos = sorted(todos_mp4, key=lambda f: os.path.getmtime(os.path.join(pasta_destino, f)), reverse=True)

            if not novos:
                raise FileNotFoundError("Nao foi possivel localizar o arquivo MP4 baixado.")

            nome_arquivo_real = novos[0]
            arquivo_mp4 = os.path.join(pasta_destino, nome_arquivo_real)

            if tem_corte:
                nome_cortado = os.path.splitext(nome_arquivo_real)[0] + '_cortado.mp4'
                arquivo_cortado = os.path.join(pasta_destino, nome_cortado)
                ok = cortar_com_ffmpeg(caminho_ffmpeg, arquivo_mp4, arquivo_cortado, tempo_inicio, tempo_fim)
                if ok and os.path.exists(arquivo_cortado):
                    os.replace(arquivo_cortado, arquivo_mp4)

            nome_arquivo = nome_arquivo_real

        with open(pronto_path, 'w', encoding='utf-8') as f:
            f.write(nome_arquivo)

    except Exception as e:
        with open(erro_path, 'w', encoding='utf-8') as f:
            f.write(f"ERRO PYTHON: {str(e)}\n\nRelatorio Completo:\n{traceback.format_exc()}")


if __name__ == '__main__':
    main()