---
template: entry
name: 'Entrevista al personaje'
description: 'Una entrevista larga en cinco partes, para hacer de una en una: ahora, el pasado, los demás, por dentro y bajo presión.'
kind: character
fields:
  # Ahora
  age: { type: number, name: 'Edad', prompt: '¿Qué edad tiene cuando empieza el libro?' }
  work: '¿A qué dedica el día, y lo eligió?'
  home: '¿Dónde duerme por la noche, y quién más está allí?'
  appearance: '¿Qué nota primero un desconocido, y qué se le escapa?'
  pockets: '¿Qué lleva siempre encima?'
  # El pasado
  childhood: '¿Quién lo crio, y qué le enseñó eso a esperar?'
  first_memory: '¿Cuál es su primer recuerdo?'
  wound: '¿Qué pasó de lo que todavía no habla?'
  pride: '¿Qué ha hecho de lo que se siente orgulloso?'
  year_before: '¿Dónde estaba un año antes de la primera página?'
  # Los demás
  closest:
    {
      type: entry,
      kinds: [character],
      name: 'La persona más cercana',
      prompt: '¿A quién llamaría a las tres de la madrugada?',
    }
  family: '¿A quién de la familia se parece, y a quién se niega a parecerse?'
  loves: '¿A quién ha querido, y cómo terminó?'
  grudge: '¿A quién le guarda rencor, y con razón?'
  old_friend: '¿Cómo lo describiría su amigo más antiguo?'
  # Por dentro
  wants: '¿Qué es lo que más quiere, y a qué renunciaría por ello?'
  fears: '¿Qué teme que los demás descubran?'
  secrets: '¿Qué no le ha contado nunca a nadie?'
  belief: '¿Qué cree sobre el mundo que la historia pondrá a prueba?'
  shame: '¿Qué hace que desearía no hacer?'
  joy: '¿Con qué pierde la noción del tiempo?'
  # Bajo presión
  temper: '¿Qué le hace perder los estribos, y qué hace entonces?'
  limit: '¿Qué no haría nunca, y qué le haría hacerlo?'
  lies: '¿Sobre qué miente, y a quién?'
  dilemma: 'Entre dos malas opciones, ¿hacia cuál se inclina?'
  arc: '¿Quién es en la última página?'
---
