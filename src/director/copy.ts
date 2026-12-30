import type { Analysis, Lang, Localized } from '../core/types.ts';

/**
 * Built-in lines, used when nobody wrote better ones. They only describe a mechanic, and the director only
 * uses a line when the recording holds the matching event, so a template can't claim something that isn't shown.
 */
type Key = 'merge.hook' | 'merge.move' | 'merge.reward' | 'match3.hook' | 'match3.move' | 'word-search.hook' | 'word-search.move' | 'combo' | 'cascade' | 'win' | 'game.hook' | 'game.move' | 'pair' | 'app.hook' | 'app.more' | 'cta.game' | 'cta.app';
const L = (en: string, ptBR: string, ptPT: string, es: string, fr: string, de: string, it: string): Localized => ({ en, 'pt-BR': ptBR, 'pt-PT': ptPT, es, fr, de, it });
export const COPY: Record<Key, Localized[]> = {
  'merge.hook': [L('Two become one', 'Dois viram um', 'Dois tornam-se um', 'Dos se vuelven uno', 'Deux ne font qu’un', 'Aus zwei wird eins', 'Due diventano uno'), L('What grows next?', 'O que nasce agora?', 'O que nasce a seguir?', '¿Qué crece ahora?', 'Qu’est-ce qui pousse ?', 'Was wächst als Nächstes?', 'Cosa cresce adesso?')],
  'merge.move': [L('Drag. Drop. Merge.', 'Arraste. Solte. Combine.', 'Arrasta. Larga. Combina.', 'Arrastra. Suelta. Fusiona.', 'Glisse. Dépose. Fusionne.', 'Ziehen. Ablegen. Verbinden.', 'Trascina. Rilascia. Unisci.'), L('Match the pairs', 'Junte os pares', 'Junta os pares', 'Une las parejas', 'Réunis les paires', 'Finde die Paare', 'Unisci le coppie'), L('Keep the board flowing', 'Mantenha o tabuleiro vivo', 'Mantém o tabuleiro vivo', 'Mantén vivo el tablero', 'Garde le plateau en vie', 'Halte das Feld in Bewegung', 'Tieni vivo il tabellone')],
  'merge.reward': [L('Discover the next one', 'Descubra o próximo', 'Descobre o próximo', 'Descubre el siguiente', 'Découvre le suivant', 'Entdecke das Nächste', 'Scopri il prossimo'), L('Every merge evolves', 'Cada fusão evolui', 'Cada fusão evolui', 'Cada fusión evoluciona', 'Chaque fusion évolue', 'Jede Fusion entwickelt sich', 'Ogni fusione evolve')],
  'match3.hook': [L('One swap. Boom.', 'Uma troca. Bum.', 'Uma troca. Bum.', 'Un cambio. Bum.', 'Un échange. Boum.', 'Ein Tausch. Bumm.', 'Uno scambio. Boom.'), L('Find the perfect swap', 'Ache a troca perfeita', 'Encontra a troca perfeita', 'Busca el cambio perfecto', 'Trouve le bon échange', 'Finde den besten Zug', 'Trova lo scambio perfetto')],
  'match3.move': [L('Line up three', 'Alinhe três', 'Alinha três', 'Alinea tres', 'Aligne-en trois', 'Drei in eine Reihe', 'Allinea tre gemme'), L('Swap. Match. Repeat.', 'Troque. Combine. Repita.', 'Troca. Combina. Repete.', 'Cambia. Combina. Repite.', 'Échange. Aligne. Recommence.', 'Tauschen. Treffen. Weiter.', 'Scambia. Abbina. Ripeti.')],
  'word-search.hook': [L('Can you spot it?', 'Você consegue achar?', 'Consegues encontrar?', '¿Puedes verla?', 'Tu le vois ?', 'Siehst du es?', 'Riesci a vederla?'), L('The words are hiding', 'As palavras se escondem', 'As palavras escondem-se', 'Las palabras se esconden', 'Les mots se cachent', 'Die Wörter verstecken sich', 'Le parole si nascondono')],
  'word-search.move': [L('Swipe the word', 'Deslize a palavra', 'Desliza a palavra', 'Desliza la palabra', 'Glisse sur le mot', 'Wische das Wort', 'Scorri la parola'), L('Up, down, diagonal', 'Vertical, diagonal, tudo', 'Vertical, diagonal, tudo', 'Vertical, diagonal, todo', 'Vertical, diagonal, tout', 'Senkrecht, diagonal, alles', 'Verticale, diagonale, tutto')],
  combo: [L('Chain the combo', 'Emende o combo', 'Encadeia o combo', 'Encadena el combo', 'Enchaîne le combo', 'Halte die Kombo', 'Concatena la combo'), L('Combo after combo', 'Combo atrás de combo', 'Combo atrás de combo', 'Combo tras combo', 'Combo sur combo', 'Kombo auf Kombo', 'Combo dopo combo')],
  cascade: [L('Watch it cascade', 'Veja a cascata', 'Vê a cascata', 'Mira la cascada', 'Regarde la cascade', 'Sieh die Kaskade', 'Guarda la cascata')],
  win: [L('Make it to the win', 'Chegue à vitória', 'Chega à vitória', 'Llega a la victoria', 'Va jusqu’à la victoire', 'Hol dir den Sieg', 'Arriva alla vittoria')],
  'game.hook': [L('Ready to play?', 'Bora jogar?', 'Pronto para jogar?', '¿Listo para jugar?', 'Prêt à jouer ?', 'Bereit zu spielen?', 'Pronto a giocare?')],
  'game.move': [L('Just one more round', 'Só mais uma partida', 'Só mais uma partida', 'Solo una partida más', 'Encore une partie', 'Nur noch eine Runde', 'Solo un’altra partita')],
  pair: [L('Every move counts', 'Cada jogada conta', 'Cada jogada conta', 'Cada jugada cuenta', 'Chaque coup compte', 'Jeder Zug zählt', 'Ogni mossa conta')],
  'app.hook': [L('Meet {name}', 'Conheça o {name}', 'Conhece o {name}', 'Conoce {name}', 'Voici {name}', 'Das ist {name}', 'Ecco {name}')],
  'app.more': [L('All in one place', 'Tudo em um só lugar', 'Tudo num só lugar', 'Todo en un solo lugar', 'Tout au même endroit', 'Alles an einem Ort', 'Tutto in un posto')],
  'cta.game': [L('Play it now', 'Jogue agora', 'Joga agora', 'Juega ahora', 'Joue maintenant', 'Jetzt spielen', 'Gioca ora')],
  'cta.app': [L('Try it today', 'Experimente hoje', 'Experimenta hoje', 'Pruébala hoy', 'Essaie dès aujourd’hui', 'Heute ausprobieren', 'Provala oggi')],
};

export const LANG_LIST: Lang[] = ['pt-BR', 'pt-PT', 'en', 'es', 'fr', 'de', 'it'];
export function line(key: string, n: number, a: Analysis): Localized | undefined {
  const l = COPY[key as Key]; if (!l) return;
  return Object.fromEntries(Object.entries(l[n % l.length]).map(([k, v]) => [k, v!.replace('{name}', a.name)])) as Localized;
}
/** On-screen labels are shown as they are in the app, whatever the video language. */
export const verbatim = (s: string): Localized => Object.fromEntries(LANG_LIST.map(l => [l, s])) as Localized;
export const say = (t: Localized | undefined, lang: Lang): string => t ? t[lang] ?? (lang === 'pt-PT' ? t['pt-BR'] : lang === 'pt-BR' ? t['pt-PT'] : undefined) ?? t.en ?? Object.values(t)[0] ?? '' : '';
