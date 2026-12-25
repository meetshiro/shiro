---
template: entry
name: 'Figureninterview'
description: 'Ein langes Interview in fünf Teilen, einer nach dem anderen: heute, die Vergangenheit, andere Menschen, das Innere und unter Druck.'
kind: character
fields:
  # Heute
  age: { type: number, name: 'Alter', prompt: 'Wie alt ist die Figur, wenn das Buch beginnt?' }
  work: 'Was macht sie den ganzen Tag, und hat sie es sich ausgesucht?'
  home: 'Wo schläft sie nachts, und wer ist sonst noch da?'
  appearance: 'Was fällt Fremden zuerst auf, und was übersehen sie?'
  pockets: 'Was hat sie immer bei sich?'
  # Die Vergangenheit
  childhood: 'Wer hat sie großgezogen, und was hat sie dadurch zu erwarten gelernt?'
  first_memory: 'Was ist ihre erste Erinnerung?'
  wound: 'Was ist passiert, worüber sie bis heute nicht spricht?'
  pride: 'Worauf ist sie stolz?'
  year_before: 'Wo war sie ein Jahr vor der ersten Seite?'
  # Andere Menschen
  closest:
    {
      type: entry,
      kinds: [character],
      name: 'Am nächsten steht ihr',
      prompt: 'Wen würde sie um drei Uhr morgens anrufen?',
    }
  family: 'Nach wem in der Familie kommt sie, und nach wem will sie auf keinen Fall kommen?'
  loves: 'Wen hat sie geliebt, und wie ist es ausgegangen?'
  grudge: 'Wem grollt sie, und zu Recht?'
  old_friend: 'Wie würde ihr ältester Freund sie beschreiben?'
  # Das Innere
  wants: 'Was will sie am meisten, und was würde sie dafür aufgeben?'
  fears: 'Wovor hat sie Angst, dass andere es herausfinden?'
  secrets: 'Was hat sie noch nie jemandem erzählt?'
  belief: 'Was glaubt sie über die Welt, das die Geschichte auf die Probe stellen wird?'
  shame: 'Was tut sie, von dem sie wünschte, sie täte es nicht?'
  joy: 'Wobei vergisst sie die Zeit?'
  # Unter Druck
  temper: 'Was bringt sie aus der Fassung, und was tut sie dann?'
  limit: 'Was würde sie niemals tun, und was würde sie doch dazu bringen?'
  lies: 'Worüber lügt sie, und wen belügt sie?'
  dilemma: 'Zwischen zwei schlechten Möglichkeiten: Wohin neigt sie?'
  arc: 'Wer ist sie auf der letzten Seite?'
---
