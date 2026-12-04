# Pasta de Áudios Locais (Hospedagem Estática via Firebase Hosting)

Você pode armazenar arquivos de áudio (`.mp3`, `.wav`, `.ogg`, `.m4a`) diretamente nesta pasta para reproduzi-los sem depender do Cloud Storage.

## Como usar

1. Copie seus arquivos de sinal ou música para esta pasta (exemplos: `sinal-entrada.mp3`, `intervalo.mp3`, `encerramento.mp3`).
2. No **Painel Admin**, acesse a aba **Biblioteca** e cadastre o áudio informando:
   - **Nome do Áudio:** `Sinal de Entrada`
   - **Link:** `audios/sinal-entrada.mp3`
3. Ao publicar com `npm run deploy`, os arquivos passam a ser servidos via HTTPS pelo Firebase Hosting.

## Alternativas Externas

- **YouTube:** Cole diretamente o link do vídeo; o motor suporta definir segundo inicial (`startSec`) e duração de reprodução (`duration`).
- **Google Drive / Dropbox:** Compartilhe o arquivo publicamente (*"Qualquer pessoa com o link pode visualizar"*) e cole o link no Painel Admin — a conversão para streaming direto é feita automaticamente.
