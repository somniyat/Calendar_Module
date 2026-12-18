// @ts-nocheck
const en = {
  today: 'today', prev: 'Previous', next: 'Next', prevYear: 'Previous year', nextYear: 'Next year',
  month: 'month', week: 'week', day: 'day', list: 'list', year: 'year',
  weekText: 'W', allDayText: 'all-day', moreText: 'more', noEventsText: 'No events to display',
  goToDate: 'Go to date', add: 'Add event', close: 'Close', viewHint: '$0 view', navLinkHint: 'Go to $0', resources: 'Rooms',
  form: {
    create: 'Create event', edit: 'Edit event', title: 'Title', titlePlaceholder: 'Event title', start: 'Start', end: 'End',
    resource: 'Resource', noResource: 'No resource', color: 'Color', delete: 'Delete', cancel: 'Cancel', save: 'Save', update: 'Update',
    titleRequired: 'Title is required.', startInvalid: 'Start date is invalid.', endInvalid: 'End date is invalid.', endBeforeStart: 'End must be after start.',
  },
};

const LOCALES = {
  en,
  fr: {
    today: "Aujourd'hui", prev: 'Précédent', next: 'Suivant', prevYear: 'Année précédente', nextYear: 'Année suivante',
    month: 'Mois', week: 'Semaine', day: 'Jour', list: 'Planning', year: 'Année',
    weekText: 'S', allDayText: 'Toute la journée', moreText: 'en plus', noEventsText: 'Aucun évènement à afficher',
    goToDate: 'Aller à une date', add: 'Ajouter un évènement', close: 'Fermer', viewHint: 'Vue $0', navLinkHint: 'Aller au $0', resources: 'Ressources',
    form: {
      create: 'Nouvel évènement', edit: "Modifier l'évènement", title: 'Titre', titlePlaceholder: "Titre de l'évènement", start: 'Début', end: 'Fin',
      resource: 'Ressource', noResource: 'Aucune ressource', color: 'Couleur', delete: 'Supprimer', cancel: 'Annuler', save: 'Enregistrer', update: 'Modifier',
      titleRequired: 'Le titre est obligatoire.', startInvalid: 'La date de début est invalide.', endInvalid: 'La date de fin est invalide.', endBeforeStart: 'La fin doit être après le début.',
    },
  },
  de: {
    today: 'Heute', prev: 'Zurück', next: 'Vor', prevYear: 'Vorheriges Jahr', nextYear: 'Nächstes Jahr',
    month: 'Monat', week: 'Woche', day: 'Tag', list: 'Terminübersicht', year: 'Jahr',
    weekText: 'KW', allDayText: 'Ganztägig', moreText: 'weitere', noEventsText: 'Keine Ereignisse anzuzeigen',
    goToDate: 'Gehe zu Datum', add: 'Termin hinzufügen', close: 'Schliessen', viewHint: 'Ansicht $0', navLinkHint: 'Gehe zu $0', resources: 'Ressourcen',
    form: {
      create: 'Neuer Termin', edit: 'Termin bearbeiten', title: 'Titel', titlePlaceholder: 'Titel des Termins', start: 'Beginn', end: 'Ende',
      resource: 'Ressource', noResource: 'Keine Ressource', color: 'Farbe', delete: 'Löschen', cancel: 'Abbrechen', save: 'Speichern', update: 'Ändern',
      titleRequired: 'Der Titel ist erforderlich.', startInvalid: 'Der Beginn ist ungültig.', endInvalid: 'Das Ende ist ungültig.', endBeforeStart: 'Das Ende muss nach dem Beginn liegen.',
    },
  },
  it: {
    today: 'Oggi', prev: 'Precedente', next: 'Successivo', prevYear: 'Anno precedente', nextYear: 'Anno successivo',
    month: 'Mese', week: 'Settimana', day: 'Giorno', list: 'Agenda', year: 'Anno',
    weekText: 'Sm', allDayText: 'Tutto il giorno', moreText: 'altri', noEventsText: 'Non ci sono eventi da visualizzare',
    goToDate: 'Vai alla data', add: 'Aggiungi evento', close: 'Chiudi', viewHint: 'Vista $0', navLinkHint: 'Vai a $0', resources: 'Risorse',
    form: {
      create: 'Nuovo evento', edit: 'Modifica evento', title: 'Titolo', titlePlaceholder: "Titolo dell'evento", start: 'Inizio', end: 'Fine',
      resource: 'Risorsa', noResource: 'Nessuna risorsa', color: 'Colore', delete: 'Elimina', cancel: 'Annulla', save: 'Salva', update: 'Aggiorna',
      titleRequired: 'Il titolo è obbligatorio.', startInvalid: 'La data di inizio non è valida.', endInvalid: 'La data di fine non è valida.', endBeforeStart: "La fine deve essere dopo l'inizio.",
    },
  },
};

/** Registers (or completes) the texts of a language: addLocale('es', { today: 'Hoy', ... }). */
export function addLocale(code, texts) {
  LOCALES[code] = { ...(LOCALES[code] || {}), ...texts };
}

export function localeTexts(locale) {
  const code = String(locale || 'en');
  const found = LOCALES[code] || LOCALES[code.split('-')[0]] || {};
  return { ...en, ...found, form: { ...en.form, ...(found.form || {}) } };
}
