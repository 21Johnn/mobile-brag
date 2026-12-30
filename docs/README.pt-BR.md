# Mobile Brag

[English](../README.md) · **Português**

Uma skill do [Claude Code](https://code.claude.com) que cria vídeos promocionais de apps e jogos mobile. Ela lê o seu projeto, compila, usa o app ou *joga o jogo de verdade* em um dispositivo, grava e edita tudo em vídeos prontos, com música e legendas.

![Quatro vídeos feitos pela skill com os projetos de demonstração deste repositório](media/demo.gif)

*Tudo o que aparece acima foi gravado e editado pela skill, com os projetos de demonstração em [`examples/`](../examples). As legendas do app à direita foram reescritas à mão no storyboard.*

> **Beta (v0.1), com foco em Android.** Testada no Windows 11 com um emulador Android 14. iOS, macOS, Linux e celulares físicos têm código, mas ainda não foram validados. Veja [o que funciona e como sabemos](CAPABILITIES.md) (em inglês).

## O que ela faz

- **Joga olhando para a tela:** merge, caça-palavras e match-3. Outros gêneros podem ser gravados com um roteiro de ações.
- **Explora apps sozinha** e depois repete o caminho gravando. Ela se recusa a tocar em botões de compra, assinatura, login ou exclusão.
- **Edita como um trailer:** 14 estilos, cortes no ritmo da música, marcação dos toques e música original sintetizada.
- **Exporta** em vertical, horizontal, quadrado, 4:5 e prévia da App Store, com legendas em 7 idiomas a partir de uma única gravação.
- **Roda localmente.** A ferramenta não envia nada e não precisa de API paga. As capturas que o Claude abre para conferir o trabalho entram na sua conversa com o Claude.

## Requisitos

| | Windows | macOS | Linux |
|---|---|---|---|
| Node.js 20+ | `winget install OpenJS.NodeJS.LTS` | `brew install node` | [nodejs.org](https://nodejs.org) |
| FFmpeg | `winget install Gyan.FFmpeg` | `brew install ffmpeg` | pacote `ffmpeg` da distribuição |
| adb | `winget install Google.PlatformTools` | `brew install --cask android-platform-tools` | `android-sdk-platform-tools` |

Você também precisa de:

- [Claude Code](https://code.claude.com).
- Um emulador Android (Android Studio → Device Manager → Create) ou um celular com a depuração USB ligada.
- O que o seu projeto exige para compilar, ou um APK pronto.
- Para iOS (não validado): um Mac com Xcode e [idb](https://fbidb.io).

## Instalação

```
git clone https://github.com/21Johnn/mobile-brag.git
cd mobile-brag
```

Depois, no Windows:

```
powershell -ExecutionPolicy Bypass -File install.ps1
```

No macOS ou Linux:

```
bash install.sh
```

O instalador copia a skill para `~/.claude/skills/mobile-brag`, instala ali cerca de 330 MB de pacotes e mostra um diagnóstico com o que estiver faltando. Leva alguns minutos; deixe terminar. Não precisa de administrador. Se `/mobile-brag` não aparecer no menu, reinicie o Claude Code.

**Atualizar:** `git pull` e rode o instalador de novo. **Remover:** rode o instalador com `--uninstall`.

## Como usar

Abra o Claude Code **na pasta do seu app** e digite:

```
/mobile-brag --dry-run
```

Isso mostra o plano sem alterar nada. Se estiver tudo certo:

```
/mobile-brag
```

Peça com suas palavras ou use as opções:

```
/mobile-brag Crie um vídeo de 15 segundos com os melhores combos, para TikTok
/mobile-brag game --mode showcase --duration 30
/mobile-brag --style cinematic --platform tiktok --language pt-BR,en
/mobile-brag --variants 3
/mobile-brag --apk caminho/do/app.apk
```

As tabelas de opções, configurações e problemas comuns estão no [README em inglês](../README.md#use). `node bin/mobile-brag.mjs --help` lista tudo.

## Resultado

```
mobile-brag-output/<app>/<execução>/
  final/             os vídeos
  report.md          o que foi gravado, o que foi escolhido e por quê, problemas
  storyboard.json    edite e rode: mobile-brag edit --run <pasta>
  raw-recordings/    gravações originais
```

Se a renderização falhar, `--resume` continua sem gravar de novo. Adicione `mobile-brag-output/` ao seu `.gitignore`.

## Licença e créditos

[MIT](../LICENSE). A música e os efeitos são sintetizados por este projeto. As fontes usam a SIL Open Font License.

O **Remotion**, que renderiza os vídeos, tem licença própria: grátis para pessoas físicas e empresas de até 3 pessoas, paga para empresas maiores. [Confira os termos](https://remotion.dev/license).

Inspirada na skill Brag, para sites. Este é um projeto independente, sem vínculo com ela, com a Anthropic ou com o Remotion.
