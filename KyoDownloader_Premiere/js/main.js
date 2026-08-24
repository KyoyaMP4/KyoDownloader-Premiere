const csInterface = new CSInterface();
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process'); 

const langModal = document.getElementById('langModal');
const btnEn = document.getElementById('btnEn');
const btnPt = document.getElementById('btnPt');
const lblUrl = document.getElementById('lblUrl');
const urlInput = document.getElementById('urlInput');
const lblDest = document.getElementById('lblDest');
const pastaInput = document.getElementById('pastaInput');
const lblFormat = document.getElementById('lblFormat');
const optVid = document.getElementById('optVid');
const optAud = document.getElementById('optAud');
const btnBaixar = document.getElementById('btnBaixar');
const statusDiv = document.getElementById('status');
const btnContato = document.getElementById('btnContato');

// NOVOS CAMPOS DE TEMPO
const inputTempoInicio = document.getElementById('tempoInicio');
const inputTempoFim = document.getElementById('tempoFim');

const extensionPath = csInterface.getSystemPath(SystemPath.EXTENSION);
const exePath = path.join(extensionPath, 'motor', 'KyoDownloaderV1.3.exe');

const tempDir = os.tmpdir();
const comandoPath = path.join(tempDir, 'kyo_comando.txt');
const prontoPath = path.join(tempDir, 'kyo_pronto.txt');
const erroPath = path.join(tempDir, 'kyo_erro.txt');

const dicionario = {
    pt: {
        url: "URL do Vídeo:", placeholderUrl: "Cole o link aqui",
        dest: "Pasta de Destino:", placeholderDest: "Selecione a pasta...",
        format: "Formato:", vid: "Vídeo (MP4)", aud: "Áudio (MP3)",
        baixar: "Baixar e Importar", status: "Aguardando...", contato: "Reportar Bug / Contato",
        erroPasta: "Selecione uma pasta!", statusBaixando: "Baixando...", 
        statusErro: "Erro no motor.", statusErroDown: "Erro ao baixar.", 
        statusPronto: "Importando...", statusSucesso: "Sucesso!"
    },
    en: {
        url: "Video URL:", placeholderUrl: "Paste link here",
        dest: "Destination Folder:", placeholderDest: "Select folder...",
        format: "Format:", vid: "Video (MP4)", aud: "Audio (MP3)",
        baixar: "Download & Import", status: "Waiting...", contato: "Report Bug / Contact",
        erroPasta: "Select a folder!", statusBaixando: "Downloading...", 
        statusErro: "Engine error.", statusErroDown: "Download error.", 
        statusPronto: "Importing...", statusSucesso: "Success!"
    }
};

let idiomaAtual = localStorage.getItem('kyo_lang');

function aplicarIdioma(lang) {
    idiomaAtual = lang;
    localStorage.setItem('kyo_lang', lang);
    langModal.style.display = "none";
    
    lblUrl.innerText = dicionario[lang].url;
    urlInput.placeholder = dicionario[lang].placeholderUrl;
    lblDest.innerText = dicionario[lang].dest;
    pastaInput.placeholder = dicionario[lang].placeholderDest;
    lblFormat.innerText = dicionario[lang].format;
    optVid.innerText = dicionario[lang].vid;
    optAud.innerText = dicionario[lang].aud;
    btnBaixar.innerText = dicionario[lang].baixar;
    statusDiv.innerText = dicionario[lang].status;
    btnContato.innerText = dicionario[lang].contato;
}

if (!idiomaAtual) {
    langModal.style.display = "flex";
    btnEn.onclick = () => aplicarIdioma('en');
    btnPt.onclick = () => aplicarIdioma('pt');
} else {
    aplicarIdioma(idiomaAtual);
}

// BOTÃO DE SUPORTE
btnContato.addEventListener('click', () => {
    const linkSuporte = "https://x.com/KyoyaEditor"; 
    csInterface.openURLInDefaultBrowser(linkSuporte);
});

document.getElementById('btnPasta').addEventListener('click', () => {
    const result = window.cep.fs.showOpenDialog(false, true, dicionario[idiomaAtual].placeholderDest, "", "");
    if (result.err === window.cep.fs.NO_ERROR && result.data.length > 0) {
        pastaInput.value = result.data[0];
    }
});

btnBaixar.addEventListener('click', () => {
    const url = urlInput.value.trim();
    const pasta = pastaInput.value.trim();
    const formato = document.getElementById('formatSelect').value;
    
    // CAPTURA DOS TEMPOS - Verifica se o elemento existe no HTML para evitar erros
    const tempoInicio = inputTempoInicio ? inputTempoInicio.value.trim() : "";
    const tempoFim = inputTempoFim ? inputTempoFim.value.trim() : "";

    if (!url) { alert("Insira uma URL!"); return; }
    if (!pasta) { alert(dicionario[idiomaAtual].erroPasta); return; }

    statusDiv.innerText = dicionario[idiomaAtual].statusBaixando + " (0%)";
    btnBaixar.disabled = true;

    if (fs.existsSync(prontoPath)) fs.unlinkSync(prontoPath);
    if (fs.existsSync(erroPath)) fs.unlinkSync(erroPath);

    // ESCREVE AS 5 LINHAS PARA O MOTOR PYTHON LER
    const conteudoComando = `${url}\n${pasta}\n${formato}\n${tempoInicio}\n${tempoFim}`;
    fs.writeFileSync(comandoPath, conteudoComando, 'utf-8');

    // Executa usando SPAWN para permitir fluxo de dados contínuo
    const child = spawn(exePath, [], { cwd: extensionPath });

    // Captura os prints do Python em tempo real
    child.stdout.on('data', (data) => {
        const output = data.toString();
        const match = output.match(/PROGRESS:([\d.]+)%/);
        
        if (match) {
            const valorPorcentagem = match[1]; // Ex: "45.2"
            statusDiv.innerText = `${dicionario[idiomaAtual].statusBaixando} (${valorPorcentagem}%)`;

            const barra = document.getElementById('barraProgresso') || document.getElementById('progress');
            if (barra) {
                barra.value = parseFloat(valorPorcentagem);
            }
        }
    });

    // Executado quando o processo do executável fecha
    child.on('close', (code) => {
        btnBaixar.disabled = false;

        if (fs.existsSync(erroPath)) {
            statusDiv.innerText = dicionario[idiomaAtual].statusErroDown;
            alert("Download Error: " + fs.readFileSync(erroPath, 'utf-8'));
            fs.unlinkSync(erroPath);
            return;
        }

        if (fs.existsSync(prontoPath)) {
            statusDiv.innerText = dicionario[idiomaAtual].statusPronto;
            const nomeArquivo = fs.readFileSync(prontoPath, 'utf-8').trim();
            const caminhoFinal = path.join(pasta, nomeArquivo).replace(/\\/g, '\\\\');

            csInterface.evalScript(`app.project.importFiles(["${caminhoFinal}"], 1, app.project.rootItem, false);`, () => {
                statusDiv.innerText = dicionario[idiomaAtual].statusSucesso;
                
                const barra = document.getElementById('barraProgresso') || document.getElementById('progress');
                if (barra) barra.value = 100;

                if (fs.existsSync(prontoPath)) fs.unlinkSync(prontoPath);
            });
        } else {
            statusDiv.innerText = "Erro Desconhecido.";
            alert("O motor fechou mas nenhuma resposta foi gerada.");
        }
    });

    child.on('error', (err) => {
        btnBaixar.disabled = false;
        statusDiv.innerText = dicionario[idiomaAtual].statusErro;
        alert("Falha crítica ao iniciar o motor:\n" + err.message);
    });
});