#!/usr/bin/env bash
# Pousser un commit deja fait, en laissant passer les autres.
#
# Le site recoit un depot toutes les quelques minutes (grille, Flash, journaux).
# Un « git push » sec echoue des qu'un autre depot arrive entre-temps, et GitHub
# envoie alors une alerte pour rien. On rejoue donc le commit par-dessus la
# branche a jour et on recommence, avec une attente irreguliere pour que deux
# taches parties ensemble ne se genent pas a chaque essai.
#
# Usage : bash tools/pousser.sh        (branche : GITHUB_REF_NAME, sinon main)
# Sort en 1 si rien n'est passe : la, c'est une vraie panne.
set -uo pipefail
branche="${GITHUB_REF_NAME:-main}"
essais="${POUSSER_ESSAIS:-8}"
attente="${POUSSER_ATTENTE:-3}"
for ((i = 1; i <= essais; i++)); do
  if git pull --rebase --autostash --quiet origin "$branche"; then
    git push origin "HEAD:${branche}" && exit 0
  else
    git rebase --abort 2>/dev/null || true
  fi
  if ((i < essais)); then
    echo "  depot refuse, nouvelle tentative (${i}/${essais})"
    sleep $((attente * i + RANDOM % (attente + 1)))
  fi
done
echo "::error::le depot n'est pas passe apres ${essais} essais"
exit 1
