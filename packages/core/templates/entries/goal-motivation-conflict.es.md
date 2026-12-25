---
template: entry
name: 'Objetivo, motivación y conflicto'
description: 'Lo que quiere, por qué y por qué no puede tenerlo, por fuera y por dentro: según Debra Dixon.'
kind: character
fields:
  # Por fuera: lo que el lector puede verle ganar o perder
  outer_goal: '¿Qué quiere que el lector pueda verle ganar o perder?'
  outer_motivation: '¿Por qué lo necesita ahora, y no hace un año?'
  outer_conflict: '¿Qué se interpone en su camino, en el mundo?'
  opponent:
    {
      type: entry,
      kinds: [character],
      name: 'Oponente',
      prompt: '¿Quién se interpone más en su camino?',
    }
  # Por dentro: lo que quiere sin decirlo
  inner_goal: '¿Qué quiere por dentro, sin decirlo?'
  inner_motivation: '¿Qué hay en su pasado que le hace necesitarlo?'
  inner_conflict: '¿Qué hay en su interior que juega en contra?'
  stakes: '¿Qué pierde si fracasa?'
  in_one_line: 'Quiere qué, por qué, pero se lo impide qué. Dilo en una línea.'
---
