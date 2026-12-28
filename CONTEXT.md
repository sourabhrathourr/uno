# UNO No Mercy

The language used to describe a room, its matches, and the players participating in them.

## Language

**Match**:
A single deal of cards that begins when play starts and ends when no player can make another play. Starting a new match resets all match-scoped choices, including whom a player supports.
_Avoid_: Round, game, hand

**Hand**:
The cards currently held by one player during a match.
_Avoid_: Match, round

**Active Player**:
A player who can still take turns in the current match because they have neither won nor been eliminated.
_Avoid_: Contender, playing player

**Inactive Player**:
A player who has no turn rights in the current match because they have won, been eliminated, been vote-kicked, or are waiting for the next match. An inactive player may remain neutral or choose an active player to support.
_Avoid_: Spectator

**Waiting Player**:
A seated room participant who joined while a match was actively playing and waits to become active when the next match starts.
_Avoid_: Spectator, late joiner

**Supporter**:
An inactive player, including a waiting player, who has publicly chosen one active player to support. A supporter participates socially without changing match rules or outcomes and cannot end their own support link.
_Avoid_: Spectator, watcher

**Supported Player**:
The active player chosen unilaterally by one or more supporters. Each support link survives disconnection and ends when this player wins, is eliminated, kicks the supporter, or the match finishes.
_Avoid_: Supporter, spectated player, target

**Support Kick**:
The supported player's removal of one supporter from their support squad, immediately revoking Support View and Squad Chat access. The kicked player may support someone else; rejoining the player who kicked them during the same match requires that player's approval of a support request.
_Avoid_: Ban, leave squad

**Vote-Kick**:
A public vote that seated participants use to make an active player inactive for the current match, or for the upcoming match when started from the lobby (soft kick). Vote-kicking an already Vote-Kicked Player starts a **Full Vote-Kick**.
_Avoid_: Ban, host kick

**Vote-Kicked Player**:
A seated player made inactive by a passed Vote-Kick. A Vote-Kicked Player remains socially present, cannot participate in gameplay or Vote-Kicks until the Vote-Kick effect clears, is visually marked as vote-kicked, and remains targetable for a Full Vote-Kick.
_Avoid_: Banned player, spectator

**Full Vote-Kick**:
A second-stage public vote targeting an already Vote-Kicked Player that removes them completely from the room and table UI, disconnects their room session, and blocks their session from rejoining until the current (or upcoming) match finishes.
_Avoid_: Permanent ban, soft kick

**Support View**:
The read-only perspective unlocked after a support link is confirmed, from which a supporter sees their supported player's full hand and live decision state. Information learned in this view may be discussed through the room's social channels.
_Avoid_: Public view, neutral spectator view

**Support Squad**:
An active player together with all players currently supporting them. The squad disbands when its active player wins or is eliminated.
_Avoid_: Team, party

**Squad Chat**:
The private match chat shared by the current members of one support squad, including its existing messages. Access ends when the squad disbands or a member leaves it, while messages already sent remain in the squad's history.
_Avoid_: Team chat, supporter chat

**Mention**:
A reference in a chat message to one or more players by identity, displayed with `@` and accompanied by a subtle notification for each recipient. Public Chat may mention anyone in the room, while Squad Chat may mention only current squad members.
_Avoid_: Tag, label

**Avatar Emoji Reaction**:
A public, cosmetic emoji that any player may send during a match. It briefly replaces the sender's animal avatar, or the supported player's avatar when sent by a supporter.
_Avoid_: Chat message, supporter power, taunt

**Support Recap**:
The end-of-match summary of how supporters moved between supported players, together with cosmetic titles earned from that activity.
_Avoid_: Match result, supporter leaderboard
