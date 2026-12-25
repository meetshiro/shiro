---
template: entry
name: 'Ziel, Motivation und Konflikt'
description: 'Was die Figur will, warum, und warum sie es nicht haben kann, außen und innen: nach Debra Dixon.'
kind: character
fields:
  # Außen: was der Leser sie gewinnen oder verlieren sehen kann
  outer_goal: 'Was will sie, das der Leser sie gewinnen oder verlieren sehen kann?'
  outer_motivation: 'Warum braucht sie es jetzt, und nicht schon vor einem Jahr?'
  outer_conflict: 'Was steht ihr draußen in der Welt im Weg?'
  opponent:
    {
      type: entry,
      kinds: [character],
      name: 'Gegenspieler',
      prompt: 'Wer steht ihr am meisten im Weg?',
    }
  # Innen: was sie will, ohne es zu sagen
  inner_goal: 'Was will sie im Inneren, ohne es zu sagen?'
  inner_motivation: 'Was in ihrer Vergangenheit lässt sie das brauchen?'
  inner_conflict: 'Was in ihr arbeitet dagegen?'
  stakes: 'Was verliert sie, wenn sie scheitert?'
  in_one_line: 'Will was, weil was, aber aufgehalten von was? Sag es in einer Zeile.'
---
