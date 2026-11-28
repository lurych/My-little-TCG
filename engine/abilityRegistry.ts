import { cardDB } from '../data/cards/cardDatabase.ts';
import type { KayouCard } from '../types/card.ts';
import type {
  AbilityAuditStatus,
  AbilityDefinition,
  AbilityKind,
  CardAbilityCompilation,
  ConditionNode,
  ContinuousModifierSpec,
  CostNode,
  EffectDuration,
  EffectInstruction,
  TargetSelector,
  TriggerEventType,
} from '../types/effects.ts';
import type { GameState } from '../types/game.ts';

// ---------------------------------------------------------------------------
// Word & Filter Helpers
// ---------------------------------------------------------------------------

function extractBracketToken(text: string): string | undefined {
  const m = text.match(/\[([^\]]+)\]/);
  return m ? m[1].trim() : undefined;
}

function extractAllBracketTokens(text: string): string[] {
  const out: string[] = [];
  const re = /\[([^\]]+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out.push(m[1].trim());
  }
  return out;
}

function parseConditionTextToNode(rawText: string): ConditionNode {
  const lower = rawText.toLowerCase();
  const nodes: ConditionNode[] = [];

  // Inline / leading condition clauses ("if ...", "while ...", "only use when ...", "as long as ...")
  // Note: check conditional phrases cleanly without falsely matching inside effect descriptions like "if you do so"
  const preClause = rawText
    .replace(/^(?:when promoted to this stage,?\s*)/i, '')
    .trim();

  // Extract explicit leading/conditional sentence if present
  const condMatch = preClause.match(
    /^(?:only use when|while|if|as long as)\s+([^,.]+(?:,\s*(?:and|or)\s*[^,.]+)*)/i
  );
  const scanText = condMatch ? condMatch[1].toLowerCase() : lower;
  const hasExplicitCond =
    /^(?:only use when|while|if|as long as)\b/i.test(preClause) ||
    /\bonly use when\b/i.test(lower);

  if (!hasExplicitCond && !/\bin your turn\b|\bin rival's turn\b/i.test(lower)) {
    return { type: 'NONE' };
  }

  // Turn checks
  if (/\bin your turn\b/.test(lower) && !/\bfor each\b/.test(lower) && /gets?\s+[+-]\d+\s+inspiration\s+in your turn/i.test(lower)) {
    nodes.push({ type: 'IS_YOUR_TURN' });
  }
  if (/\bin rival's turn\b/.test(lower)) {
    nodes.push({ type: 'IS_RIVAL_TURN' });
  }

  // Face-down scenes <= face-up scenes (BP03-SR04)
  if (/no more face-down scenes than face-up scenes/.test(scanText)) {
    nodes.push({ type: 'FACE_DOWN_LEQ_FACE_UP' });
  }

  // Scene turned up this turn (BP03-U07)
  if (/any face-down scene in your scene area is turned up in this turn/.test(scanText)) {
    nodes.push({ type: 'SCENE_TURNED_UP_THIS_TURN' });
  }

  // Plans comparison
  if (/rival has more plans than you/.test(scanText)) {
    nodes.push({ type: 'PLAN_COMPARE', op: 'rival_gt_self' });
  }
  const planMin = scanText.match(/there (?:are|is) (\d+) or more plans? in your story area/);
  if (planMin) {
    nodes.push({ type: 'PLAN_COMPARE', op: 'self_gte', count: Number(planMin[1]) });
  }

  // Scene counts
  const sceneMin = scanText.match(/there (?:are|is) (\d+) or more scenes? in your scene area/);
  if (sceneMin) {
    nodes.push({ type: 'SCENE_COUNT', owner: 'self', filter: 'all', minCount: Number(sceneMin[1]) });
  }
  if (/any untapped scene in your scene area|have an untapped scene card/.test(scanText)) {
    nodes.push({ type: 'SCENE_COUNT', owner: 'self', filter: 'untapped', minCount: 1 });
  }
  if (/any face-down scene in your scene area/.test(scanText)) {
    nodes.push({ type: 'SCENE_COUNT', owner: 'self', filter: 'face_down', minCount: 1 });
  }
  if (/any face-down tapped scene in your scene area/.test(scanText)) {
    nodes.push({ type: 'SCENE_COUNT', owner: 'self', filter: 'face_down_tapped', minCount: 1 });
  }
  if (/any face-up scene in rival's scene area/.test(scanText)) {
    nodes.push({ type: 'LEGACY_TEXT', expression: rawText });
  }

  // Exact or min character counts in adventure area
  const charCountMatch = scanText.match(/there (?:are|is) (\d+)( or more)? characters? in your adventure area/);
  if (charCountMatch) {
    const n = Number(charCountMatch[1]);
    nodes.push(
      charCountMatch[2]
        ? { type: 'CHAR_COUNT', owner: 'self', minCount: n }
        : { type: 'CHAR_COUNT', owner: 'self', exactCount: n }
    );
  }
  if (/there is no character in your adventure area/.test(scanText)) {
    nodes.push({ type: 'NO_CHAR_IN_AREA', owner: 'self' });
  }
  if (/any character in rival's adventure area/.test(scanText)) {
    nodes.push({ type: 'CHAR_COUNT', owner: 'rival', minCount: 1 });
  }
  const rivalInspMin = scanText.match(/any character with inspiration (\d+) or more in rival's adventure area/);
  if (rivalInspMin) {
    nodes.push({ type: 'CHAR_COUNT', owner: 'rival', minCount: 1, minInspo: Number(rivalInspMin[1]) });
  }
  if (/any character with a? ?<treat>|any character that has a <treat>/.test(scanText)) {
    nodes.push({ type: 'CHAR_COUNT', owner: 'self', minCount: 1, hasTreat: true });
  }
  if (/any character(?: in your adventure area)? adorned with an item|this character is adorned with an? item|while adorned/.test(scanText)) {
    if (/this character is adorned/.test(scanText)) {
      nodes.push({ type: 'SELF_ADORNED' });
    } else {
      nodes.push({ type: 'CHAR_COUNT', owner: 'self', minCount: 1, adorned: true });
    }
  }
  if (/any character with a present|has a present/.test(scanText)) {
    nodes.push({ type: 'CHAR_COUNT', owner: 'self', minCount: 1, hasPresent: true });
  }

  // Events/Items in retirement
  const evRet = scanText.match(/(\d+) or more events? in your retirement area/);
  if (evRet) {
    nodes.push({ type: 'ANY_CARD_TYPE_IN_RETIREMENT', owner: 'self', cardType: 'event', minCount: Number(evRet[1]) });
  } else if (/any event in your retirement area/.test(scanText)) {
    nodes.push({ type: 'ANY_CARD_TYPE_IN_RETIREMENT', owner: 'self', cardType: 'event', minCount: 1 });
  }
  if (/any item in your retirement area/.test(scanText)) {
    nodes.push({ type: 'ANY_CARD_TYPE_IN_RETIREMENT', owner: 'self', cardType: 'item', minCount: 1 });
  }

  // Bracketed keyword in area: [Pet], [Rarity], etc.
  const areaKwRegex =
    /(?:there (?:is|are) )?(?:(\d+) or more |any )(other )?\[([^\]]+)\](?:\s+or\s+\[([^\]]+)\])?\s+in\s+(your|rival's)\s+(adventure|retirement)\s+area/gi;
  let m: RegExpExecArray | null;
  while ((m = areaKwRegex.exec(scanText)) !== null) {
    const minCount = m[1] ? Number(m[1]) : 1;
    const excludeSelf = Boolean(m[2]);
    const kws = [m[3], ...(m[4] ? [m[4]] : [])];
    const owner = m[5] === "rival's" ? 'rival' : 'self';
    const area = m[6] === 'retirement' ? 'retirement' : 'adventure';
    nodes.push({ type: 'ANY_KEYWORD_IN_AREA', owner, area, keywords: kws, excludeSelf, minCount });
  }

  // Fallback to legacy structured check expression if complex condition clause had unrecognized atoms
  if (nodes.length === 0 && hasExplicitCond) {
    return { type: 'LEGACY_TEXT', expression: rawText };
  }
  if (nodes.length === 0) return { type: 'NONE' };
  return nodes.length === 1 ? nodes[0] : { type: 'ALL', children: nodes };
}

function parseCostNode(costStr?: string, bodyText?: string): CostNode {
  const combined = `${costStr || ''} ${bodyText || ''}`.toLowerCase();
  const costs: CostNode[] = [];
  if (/\btap\b/.test((costStr || '').toLowerCase()) || /^\{?tap\}?\s/i.test((bodyText || '').trim())) {
    costs.push({ type: 'TAP_SELF' });
  }
  const discMatch = combined.match(/discard\s+(\d+)\s+card/);
  if (discMatch && (costStr || /discard\s+\d+\s+card[^,.;]*,/i.test(bodyText || ''))) {
    // Only treat discard as a cost if specified in cost or prefixed as cost clause before comma (wait: instruction still handles execution if non-cost)
    if (costStr?.toLowerCase().includes('discard')) {
      costs.push({ type: 'DISCARD', count: Number(discMatch[1]) });
    }
  }
  const treatMatch = (costStr || '').toLowerCase().match(/remove\s+(\d+)\s+<treat>/);
  if (treatMatch) {
    costs.push({ type: 'REMOVE_TREAT', count: Number(treatMatch[1]) });
  }
  if (/move this character to story area/i.test(bodyText || '')) {
    costs.push({ type: 'MOVE_SELF_TO_STORY_PLAN' });
  }
  if (costs.length === 0) return { type: 'NONE' };
  return costs.length === 1 ? costs[0] : { type: 'COMPOSITE', costs };
}

function parseDuration(text: string): EffectDuration {
  const lower = text.toLowerCase();
  if (lower.includes('until the end of this contact')) return 'UNTIL_END_OF_CONTACT';
  if (lower.includes('until the end of turn') || lower.includes('until end of turn') || lower.includes('this turn')) {
    return 'UNTIL_END_OF_TURN';
  }
  if (lower.includes('[passive]') || lower.startsWith('while ') || lower.includes('adorned character gets')) {
    return 'WHILE_ON_FIELD';
  }
  return 'INSTANT';
}

function parseTargetSelector(text: string): TargetSelector | undefined {
  const lower = text.toLowerCase();
  const kws = extractAllBracketTokens(text);

  // Switch positions between 2 Rival Characters (BP04-SPR17)
  if (/choose 2 characters in rival's adventure area,\s*they switch positions/i.test(lower)) {
    return { kind: 'RIVAL_CHAR', count: 2, distinctSlots: true };
  }
  // Same-Inspiration 2 Ally Characters (BP04-SPR21)
  if (/choose 2 characters that have the same inspiration in your adventure area/i.test(lower)) {
    return { kind: 'ALLY_CHAR', count: 2, sameInspoPair: true };
  }
  // Choose 1 Character that has no Present in Rival's Adventure Area
  if (/choose 1 character that has no present in rival's adventure area/i.test(lower)) {
    return { kind: 'RIVAL_CHAR', count: 1, noPresent: true };
  }
  // Choose 1/2 Character(s) with Inspiration X or less in Rival's Adventure Area
  const rivalMaxInsp = lower.match(/choose (\d+) (?:other )?(?:\[([^\]]+)\]|character)s? with inspiration (\d+) or less in rival's adventure area/);
  if (rivalMaxInsp) {
    return {
      kind: 'RIVAL_CHAR',
      count: Number(rivalMaxInsp[1]),
      filter: rivalMaxInsp[2],
      maxInspo: Number(rivalMaxInsp[3]),
    };
  }
  const rivalCostFilter = lower.match(/choose (\d+) characters? with cost of force of harmony (\d+) or (less|more) in rival's adventure area/);
  if (rivalCostFilter) {
    return {
      kind: 'RIVAL_CHAR',
      count: Number(rivalCostFilter[1]),
      ...(rivalCostFilter[3] === 'less'
        ? { maxCost: Number(rivalCostFilter[2]) }
        : { minCost: Number(rivalCostFilter[2]) }),
    };
  }
  // Rival character generic
  const rivalGeneric = lower.match(/choose (\d+) (?:\[([^\]]+)\]|character)s?(?: adorned with an item)? in rival's adventure area/);
  if (rivalGeneric) {
    return {
      kind: 'RIVAL_CHAR',
      count: Number(rivalGeneric[1]),
      filter: rivalGeneric[2] || (kws.length > 0 && lower.includes(`[${kws[0].toLowerCase()}] in rival`) ? kws[0] : undefined),
    };
  }
  // Ally target (excluding Switch this Character with 1 other)
  if (/choose (\d+) (?:other )?(?:character|\[([^\]]+)\])s?(?: that has (?:no|a) present| adorned with an item| with [^\n,]+)? in your adventure area/i.test(lower)) {
    const m = lower.match(/choose (\d+) (other )?(?:character|\[([^\]]+)\])s?( that has a present| that has no present| adorned with an item)? in your adventure area/i);
    if (m) {
      return {
        kind: 'ALLY_CHAR',
        count: Number(m[1]),
        excludeSelf: Boolean(m[2]),
        filter: m[3],
        hasPresent: m[4]?.includes('has a present') || undefined,
        noPresent: m[4]?.includes('no present') || undefined,
        adornedOnly: m[4]?.includes('adorned') || undefined,
      };
    }
  }
  // Retirement picker
  if (/in your retirement area,?\s*add/i.test(lower)) {
    const count = /choose 1 [^\n,]+ and 1 [^\n,]+ in your retirement area/i.test(lower) ? 2 : 1;
    const costMatch = lower.match(/cost of force of harmony (\d+) or less/);
    return {
      kind: 'RETIREMENT_CARD',
      filter: kws[0] || (lower.includes('event') ? 'event' : lower.includes('item') ? 'item' : 'any'),
      maxCost: costMatch ? Number(costMatch[1]) : undefined,
      count,
    };
  }
  return undefined;
}

function splitClausesForCompilation(rawText: string): string[] {
  // Strip condition prefix before compiling execution instructions
  let body = rawText.trim();
  body = body.replace(/^when promoted to this stage,?\s*/i, '');
  body = body.replace(/^\{[^}]+\}\s*/g, '');
  const leadingCond = body.match(/^(?:only use when|while|if)\s+[^,.]+(?:,\s*(?:and|or)\s*[^,.]+)*[.,]\s*(.*)$/i);
  if (leadingCond && leadingCond[1] && !/^(?:you do so|it would retire)/i.test(leadingCond[1])) {
    body = leadingCond[1].trim();
  }
  return body
    .split(/\.\s+(?=[A-Z])|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function compileInstructionClauses(rawText: string, card: KayouCard): EffectInstruction[] {
  const lower = rawText.toLowerCase();
  const instructions: EffectInstruction[] = [];
  const duration = parseDuration(rawText);

  // Special named unique cards & compound sequences
  if (card.printedNumber === 'BP03-SPR07' || card.printedNumber === 'BP04-SPR07') {
    if (lower.includes('you win the game') || lower.includes('win the match')) {
      instructions.push({ op: 'WIN_GAME', reason: `${card.name} (${card.printedNumber}) victory condition fulfilled!` });
      return instructions;
    }
  }
  if (card.printedNumber === 'BP02-SPR10') {
    instructions.push({ op: 'BAKING_LESSON' });
    return instructions;
  }
  if (card.printedNumber === 'BP04-SPR13') {
    instructions.push({ op: 'SOMNAMBULA_GUESS' });
    return instructions;
  }
  // BP01-C46 missing comma fix
  if (card.printedNumber === 'BP01-C46') {
    return [{ op: 'RETIREMENT_TO_HAND', filter: 'Rarity', count: 1 }];
  }
  // BP03-C27 dual Event + Nightmare Night
  if (card.printedNumber === 'BP03-C27') {
    return [
      { op: 'RETIREMENT_TO_HAND', filter: 'event', count: 1 },
      { op: 'RETIREMENT_TO_HAND', filter: 'Nightmare Night', count: 1 },
    ];
  }
  // BP03-CR12 dual Event + Item
  if (card.printedNumber === 'BP03-CR12') {
    return [
      { op: 'RETIREMENT_TO_HAND', filter: 'event', count: 1 },
      { op: 'RETIREMENT_TO_HAND', filter: 'item', count: 1 },
    ];
  }
  // SD01F-SR01 Event or Item
  if (card.printedNumber === 'SD01F-SR01') {
    return [{ op: 'RETIREMENT_TO_HAND', filter: 'event_or_item', count: 1 }];
  }
  // BP03-C34 & BP03-GR03 Treat on BOTH your and Rival's [Nightmare Night]
  if (card.printedNumber === 'BP03-C34' || card.printedNumber === 'BP03-GR03') {
    return [{ op: 'PUT_TREAT', scope: 'both_all', filter: 'Nightmare Night' }];
  }
  // BP02-C30 Hurricane Fluttershy: Move 1 [Pegasus] to an empty Slot (optional)
  if (card.printedNumber === 'BP02-C30') {
    return [{ op: 'MOVE_TO_EMPTY_SLOT', selector: { kind: 'ALLY_CHAR', filter: 'Pegasus', count: 1 }, optional: true }];
  }
  // BP02-C42 May the Best Pet Win!: Choose 1 [Pet], +1 Inspo until end of turn, Move to empty Slot
  if (card.printedNumber === 'BP02-C42') {
    return [
      {
        op: 'MOVE_TO_EMPTY_SLOT',
        selector: { kind: 'ALLY_CHAR', filter: 'Pet', count: 1 },
        buffDelta: 1,
        optional: false,
      },
    ];
  }
  // BP04-C39 face-down tapped Scene -> turn up, untap
  if (card.printedNumber === 'BP04-C39') {
    return [{ op: 'SCENE_FLIP', owner: 'self', toFaceUp: true, count: 1, tappedOnly: true, alsoUntap: true }];
  }
  // BP04-C46 mill 3 then pick [Rarity]
  if (card.printedNumber === 'BP04-C46') {
    return [
      { op: 'MILL_TOP_TO_RETIREMENT', count: 3 },
      { op: 'RETIREMENT_TO_HAND', filter: 'Rarity', count: 1 },
    ];
  }
  // BP02-SPR27 Intelligence Toys Pre-plan
  if (card.printedNumber === 'BP02-SPR27') {
    return [{ op: 'PREPLAN_ADORN_ITEM' }];
  }

  // Modal ("Choose 1:" / "Choose 1 effect:")
  if (/choose 1(?:\s+effect|\s+of the following)?[:：]/i.test(rawText) || /\n•|\n1\./.test(rawText)) {
    const branches = rawText
      .replace(/^.*?(?:choose 1(?:\s+effect|\s+of the following)?[:：]\s*)/is, '')
      .split(/\n|(?=[①②③•])|(?:\s+or\s+(?=(?:draw|choose|put|move)))/i)
      .map((s) => s.replace(/^[①②③•\-*\d.)]+\s*/, '').trim())
      .filter((s) => s.length > 4);
    if (branches.length >= 2) {
      return [{ op: 'MODAL_CHOICE', prompt: `${card.name}: Choose an effect`, rawBranchTexts: branches }];
    }
  }

  // Mill then recover
  const millMatch = lower.match(/move the top (\d+) cards? of your deck to retirement area/);
  if (millMatch) {
    instructions.push({ op: 'MILL_TOP_TO_RETIREMENT', count: Number(millMatch[1]) });
  }

  // Reveal top N pick M
  const revMatch = lower.match(/reveal the top (\d+) cards? of (?:the|your) deck,\s*choose (\d+) ([^,]+) from them,\s*add (?:it|them) to hand,\s*move the rest to (retirement area|the bottom of the deck)/);
  if (revMatch) {
    instructions.push({
      op: 'REVEAL_TOP_PICK_TO_HAND',
      revealCount: Number(revMatch[1]),
      pickCount: Number(revMatch[2]),
      filter: revMatch[3].replace(/[\[\]]/g, '').trim(),
      restTo: revMatch[4].includes('bottom') ? 'bottom' : 'retirement',
    });
    return instructions;
  }

  // Look at top N put top or bottom
  const lookMatch = lower.match(/look at the top (\d+|one|) ?cards? of your deck/);
  if (lookMatch) {
    instructions.push({
      op: 'LOOK_TOP_REORDER_KEEP_OR_BOTTOM',
      count: lookMatch[1] && lookMatch[1] !== 'one' ? Number(lookMatch[1]) : 1,
    });
  }

  // Optional discard then
  const optDisc = rawText.match(/you can discard (\d+)\s*([^,]*),\s*if you do so,\s*(.+)$/i);
  if (optDisc) {
    const reqKws = extractAllBracketTokens(optDisc[2]);
    instructions.push({
      op: 'OPTIONAL_DISCARD_THEN',
      count: Number(optDisc[1]),
      requiredKeywordOr: reqKws.length > 0 ? reqKws : undefined,
      thenInstructions: compileInstructionClauses(optDisc[3], card),
      rawThenText: optDisc[3],
    });
    return instructions;
  }

  // Draw
  const drawMatch = lower.match(/draw (\d+) cards?/);
  if (drawMatch && !/each time|when you|whenever/i.test(lower)) {
    instructions.push({ op: 'DRAW', owner: 'self', count: Number(drawMatch[1]) });
  }
  const rivalDrawMatch = lower.match(/rival draws? (\d+) cards?/);
  if (rivalDrawMatch) {
    instructions.push({ op: 'DRAW', owner: 'rival', count: Number(rivalDrawMatch[1]) });
  }

  // Discard
  if (/choose (\d+) cards? from rival's hand randomly,\s*move them to retirement area/i.test(lower)) {
    const dm = lower.match(/choose (\d+) cards? from rival's hand/);
    instructions.push({ op: 'DISCARD', owner: 'rival', count: Number(dm?.[1] ?? 1), random: true });
  } else if (/rival discards? (\d+) cards?/i.test(lower)) {
    const dm = lower.match(/rival discards? (\d+) cards?/);
    instructions.push({ op: 'DISCARD', owner: 'rival', count: Number(dm?.[1] ?? 1) });
  } else {
    const dm = lower.match(/discard (\d+) cards?/);
    if (dm && !/up to \d+/i.test(lower)) {
      instructions.push({ op: 'DISCARD', owner: 'self', count: Number(dm[1]) });
    }
  }

  // Retirement recovery (all comma/no-comma variants)
  if (/in your retirement area,?\s*add/i.test(lower)) {
    const costMatch = lower.match(/cost of force of harmony (\d+) or less/);
    const tok = extractBracketToken(rawText);
    const f = tok ?? (lower.includes('event or item') ? 'event_or_item' : lower.includes('event') ? 'event' : lower.includes('item') ? 'item' : 'any');
    instructions.push({
      op: 'RETIREMENT_TO_HAND',
      filter: f,
      maxCost: costMatch ? Number(costMatch[1]) : undefined,
      count: 1,
    });
  }
  if (/in your retirement area,?\s*move it to adventure area/i.test(lower)) {
    const costMatch = lower.match(/cost of force of harmony (\d+) or less/);
    instructions.push({
      op: 'RETIREMENT_TO_ADVENTURE',
      filter: extractBracketToken(rawText) ?? 'character',
      maxCost: costMatch ? Number(costMatch[1]) : undefined,
    });
  }
  if (/in your retirement area,?\s*put it in your story area as a plan/i.test(lower)) {
    instructions.push({ op: 'RETIREMENT_TO_PLAN', filter: extractBracketToken(rawText) ?? 'character' });
  }

  // Buffs & Debuffs
  const selfBuff = lower.match(/this character gets ([+-]\d+) inspiration/);
  if (selfBuff) {
    instructions.push({ op: 'BUFF_SELF', delta: Number(selfBuff[1]), duration });
  }
  const allBuff = lower.match(/all (?:(other) )?(?:\[([^\]]+)\]|characters?) in (your|rival's) adventure area gets? ([+-]\d+) inspiration/);
  if (allBuff) {
    instructions.push({
      op: 'BUFF_ALL_CHARS',
      owner: allBuff[3] === "rival's" ? 'rival' : 'self',
      excludeSelf: Boolean(allBuff[1]),
      filter: allBuff[2],
      delta: Number(allBuff[4]),
      duration,
    });
  }
  const eachBuff = lower.match(/each (?:(other) )?(?:\[([^\]]+)\]|character) in (your|rival's) adventure area gets? ([+-]\d+) inspiration/);
  if (eachBuff) {
    instructions.push({
      op: 'BUFF_ALL_CHARS',
      owner: eachBuff[3] === "rival's" ? 'rival' : 'self',
      excludeSelf: Boolean(eachBuff[1]),
      filter: eachBuff[2],
      delta: Number(eachBuff[4]),
      duration,
    });
  }
  const targetBuff = lower.match(/choose (\d+) [^.\n]+,\s*(?:it|they) gets? ([+-]\d+) inspiration/);
  if (targetBuff && !allBuff && !eachBuff) {
    const sel = parseTargetSelector(rawText);
    if (sel) {
      instructions.push({
        op: 'BUFF_TARGET_CHAR',
        owner: sel.kind === 'RIVAL_CHAR' ? 'rival' : 'self',
        selector: sel,
        delta: Number(targetBuff[2]),
        duration,
      });
    }
  }

  // Retire Target
  if (/to retire\.?$/i.test(lower) && /choose \d+/i.test(lower)) {
    const sel = parseTargetSelector(rawText);
    if (sel) instructions.push({ op: 'RETIRE_TARGET_CHAR', selector: sel });
  }

  // Tap / Untap Character
  if (/choose \d+ characters? in (?:your|rival's) adventure area,\s*tap/i.test(lower)) {
    const sel = parseTargetSelector(rawText);
    if (sel) instructions.push({ op: 'TAP_TARGET_CHAR', selector: sel });
  }
  if (/untap this character/i.test(lower)) {
    instructions.push({ op: 'UNTAP_SELF_CHAR' });
  }

  // Movement & Switch Positions
  if (/switch positions with/i.test(lower) || /they switch positions/i.test(lower)) {
    instructions.push({
      op: 'SWITCH_POSITIONS',
      owner: lower.includes("rival's adventure area") ? 'rival' : 'self',
      withSelf: /this character switches positions/i.test(lower),
      selector: parseTargetSelector(rawText),
    });
  } else if (/move (?:it|this character) to an empty slot/i.test(lower)) {
    instructions.push({
      op: 'MOVE_TO_EMPTY_SLOT',
      selector: /choose 1/i.test(lower) ? (parseTargetSelector(rawText) ?? { kind: 'SELF' }) : { kind: 'SELF' },
      optional: /you can/i.test(lower),
    });
  }

  // Scene operations
  if (/choose (\d+) (?:face-down )?(?:tapped )?scenes? in your scene area,\s*(?:turn (?:it|them) up,?\s*)?untap/i.test(lower)) {
    const cm = lower.match(/choose (\d+)/);
    instructions.push({ op: 'SCENE_UNTAP', owner: 'self', count: Number(cm?.[1] ?? 1) });
  }
  const flipMatch = lower.match(/choose (\d+) face-(up|down) scenes? in (your|rival's|your and your rival's) scene areas?(?: separately)?,\s*turn (?:it|them) (up|down)(?:,\s*(tap|untap) it)?/i);
  if (flipMatch) {
    const owner = flipMatch[3].includes('and') ? 'both' : flipMatch[3].includes('rival') ? 'rival' : 'self';
    instructions.push({
      op: 'SCENE_FLIP',
      owner,
      toFaceUp: flipMatch[4] === 'up',
      count: Number(flipMatch[1]),
      alsoTap: flipMatch[5] === 'tap',
      alsoUntap: flipMatch[5] === 'untap',
    });
  }

  // Treats & Presents
  if (/put 1 <treat>/i.test(lower)) {
    if (/your and your rival/i.test(lower)) {
      instructions.push({ op: 'PUT_TREAT', scope: 'both_all', filter: extractBracketToken(rawText) });
    } else if (/each/i.test(lower)) {
      instructions.push({ op: 'PUT_TREAT', scope: 'self_all', filter: extractBracketToken(rawText) });
    } else {
      instructions.push({ op: 'PUT_TREAT', scope: 'self_target', filter: extractBracketToken(rawText) });
    }
  }
  const presMatch = rawText.match(/put 1 <([^>]+?)'s Present> on/i);
  if (presMatch) {
    instructions.push({
      op: 'PUT_PRESENT',
      presentOwnerName: presMatch[1],
      scope: /each character in your and your rival/i.test(lower)
        ? 'all_both_chars'
        : /each character in your adventure area/i.test(lower)
          ? 'all_self_chars'
          : 'target_self_char',
    });
  }
  if (/unwrap it|unwrap 1 present|unwrap target present/i.test(lower)) {
    instructions.push({ op: 'UNWRAP_PRESENT', count: 1 });
  }

  // Plans
  if (/look at (?:it|them)|look at \d+ plans? in rival's story area/i.test(lower) && lower.includes('plan')) {
    const cm = lower.match(/choose (\d+) plans?/);
    instructions.push({ op: 'INSPECT_RIVAL_PLANS', count: Number(cm?.[1] ?? 1) });
  }
  if (/reorder|rearrange.*plans?/i.test(lower)) {
    instructions.push({ op: 'REORDER_SELF_PLANS' });
  }
  if (/move 1 plan in rival's story area to retirement area|choose 1 plan in rival's story area, move it to retirement/i.test(lower)) {
    instructions.push({ op: 'REMOVE_RIVAL_PLAN' });
  }

  // Item retirement
  if (/adorning item in rival's adventure area,\s*move it to retirement area/i.test(lower)) {
    instructions.push({ op: 'RETIRE_RIVAL_ITEM', count: 1 });
  }
  if (/move the \[[^\]]+\] adorned with this character to retirement area/i.test(lower)) {
    instructions.push({ op: 'RETIRE_SELF_ADORNED_ITEM', buffDelta: selfBuff ? Number(selfBuff[1]) : 0 });
  }

  // Cost reduction & Protection
  const costRed = lower.match(/the next ([^\s,]+(?:\s+[^\s,]+)?) gets? -(\d+) cost of force of harmony/i);
  if (costRed) {
    instructions.push({ op: 'COST_REDUCTION', targetFilter: costRed[1], amount: Number(costRed[2]), scope: 'next_card_this_turn' });
  }
  if (/won't retire in contact/i.test(lower)) {
    instructions.push({
      op: 'PREVENT_CONTACT_RETIRE',
      scope: /your and your rival/i.test(lower)
        ? 'all_both_chars'
        : /choose 1/i.test(lower)
          ? 'target_self_char'
          : /this character won't retire in contact/i.test(lower)
            ? 'self'
            : 'all_self_chars',
    });
  }

  // Story fallback descriptor so every clause is accounted for
  if (instructions.length === 0 && card.subtype === 'story') {
    instructions.push({ op: 'STORY_REWARD_TEXT', text: rawText });
  } else if (instructions.length === 0 && rawText.trim()) {
    instructions.push({ op: 'STORY_REWARD_TEXT', text: rawText });
  }

  // Suppress lint unused helper if splitClauses isn't needed directly here
  void splitClausesForCompilation;
  return instructions;
}

function compileContinuousModifier(text: string, card: KayouCard): ContinuousModifierSpec | undefined {
  const lower = text.toLowerCase();

  // Replacement shields
  if (card.printedNumber === 'BP04-GR12') {
    return { target: 'other_self', replacementShield: 'contact_return_other_to_hand' };
  }
  if (/this character won't retire in contact/i.test(lower)) {
    return { target: 'self', replacementShield: 'contact_retire' };
  }
  if (/this character won't retire by effects of events/i.test(lower)) {
    return { target: 'self', replacementShield: 'event_retire' };
  }
  if (card.subtype === 'item') {
    if (card.printedNumber === 'BP03-SPR24') {
      return { target: 'adorned_char', replacementShield: 'item_absorb_any_debuff_rival' };
    }
    if (card.printedNumber === 'BP04-SPR28' && /instead/i.test(lower)) {
      return { target: 'adorned_char', replacementShield: 'item_absorb_any_buff_ally' };
    }
    if (/when adorned character retires in contact, move this item to retirement area instead/i.test(lower)) {
      return { target: 'adorned_char', replacementShield: 'item_absorb_contact' };
    }
  }

  // Party Cannon BP02-SPR24
  if (card.printedNumber === 'BP02-SPR24') {
    return {
      target: 'adorned_char',
      scaling: { perCountOf: 'chars_both_areas', multiplier: 1 },
    };
  }
  // Party Cart BP02-SPR25
  if (card.printedNumber === 'BP02-SPR25') {
    return {
      target: 'adorned_char',
      inspoDelta: 1,
      scaling: { perCountOf: 'party_cart_in_retirement', multiplier: 1 },
    };
  }
  // Present-scaling BP04-SPR24 cost reduction + rival turn +2
  if (card.printedNumber === 'BP04-SPR24') {
    return {
      target: 'adorned_char',
      inspoDelta: 2,
      turnRestriction: 'rival_turn',
      scaling: { perCountOf: 'presents_both_areas', multiplier: -1 },
    };
  }

  // Cost reduction when played from Hand
  const costRed = lower.match(/this (?:character|item) gets? -(\d+) cost of force of harmony when played from hand/);
  if (costRed) {
    const scalePet = /for each \[pet\]/i.test(lower);
    const scaleTreat = /for each <treat>/i.test(lower);
    return {
      target: 'hand_cost_self',
      costDelta: -Number(costRed[1]),
      ...(scalePet ? { scaling: { perCountOf: 'pets_self_area', multiplier: -1 } } : {}),
      ...(scaleTreat ? { scaling: { perCountOf: 'treats_both_areas', multiplier: -1 } } : {}),
    };
  }

  // Inspiration modifiers
  const inspoMatch = lower.match(/(this character|adorned character|other characters? in your adventure area|all characters? in (?:your|rival's) adventure area|each tapped character in (?:your|rival's) adventure area|every \[?unicorn\]? in your adventure area)\s+(?:with [^g]+ )?(?:gets?|gains?)\s+([+-]\d+)\s+inspiration/);
  if (inspoMatch) {
    const subj = inspoMatch[1];
    const delta = Number(inspoMatch[2]);
    const target: ContinuousModifierSpec['target'] =
      subj.includes('adorned')
        ? 'adorned_char'
        : subj.includes('other')
          ? 'other_self'
          : subj.includes("rival's")
            ? 'all_rival'
            : subj.includes('all') || subj.includes('every') || subj.includes('each')
              ? 'all_self'
              : 'self';
    const turnRestriction: ContinuousModifierSpec['turnRestriction'] = lower.includes('in your turn')
      ? 'self_turn'
      : lower.includes("in rival's turn")
        ? 'rival_turn'
        : 'always';
    return { target, inspoDelta: delta, turnRestriction };
  }

  return undefined;
}

function inferTriggerFromPassiveText(text: string): TriggerEventType | undefined {
  const lower = text.toLowerCase();
  if (/when you use an event/.test(lower)) return 'ON_EVENT_CAST';
  if (/when a character moves or switches/.test(lower)) return 'ON_CHARACTER_MOVED';
  if (/when you adorn a character with an item|each time you adorn/.test(lower)) return 'ON_ITEM_ADORNED';
  if (/when an adorning item .* moved to retirement area/.test(lower)) return 'ON_ITEM_RETIRED';
  if (/each time you discard a card/.test(lower)) return 'ON_CARD_DISCARDED';
  if (/when a character .* retires|when another character .* retires/.test(lower)) return 'ON_RETIRE';
  if (/each time 1 present .* unwrapped|when the present on this character is unwrapped/.test(lower)) return 'ON_PRESENT_UNWRAPPED';
  if (/when .* <treat> .* removed|each time 1 <treat>/.test(lower)) return 'ON_TREAT_REMOVED';
  if (/when a character played from your hand enters adventure area/.test(lower)) return 'ON_ENTER_ADVENTURE';
  if (/in your upkeep|at the start of your turn/.test(lower)) return 'ON_TURN_START';
  if (/at the end of (?:your )?turn/.test(lower)) return 'ON_TURN_END';
  return undefined;
}

// ---------------------------------------------------------------------------
// Card Compiler
// ---------------------------------------------------------------------------

function compileSingleCard(card: KayouCard): CardAbilityCompilation {
  const abilities: AbilityDefinition[] = [];
  const raw = (card.rawEffectText || '').trim();

  // Handle genuine catalog ambiguity explicitly (without altering original card JSON!)
  if (card.id === 'BP01::BP01-SR06') {
    abilities.push({
      id: `${card.id}#0`,
      sourceCardId: card.id,
      sourceCardNumber: card.cardNumber,
      sourcePrintedNumber: card.printedNumber,
      sourceName: card.name,
      subtype: card.subtype,
      kind: 'continuous',
      rawText: raw,
      condition: { type: 'ANY_KEYWORD_IN_AREA', owner: 'self', area: 'adventure', keywords: ['Opal'], minCount: 1 },
      cost: { type: 'NONE' },
      instructions: [{ op: 'DRAW', owner: 'self', count: 1 }],
      duration: 'INSTANT',
      auditStatus: 'AMBIGUOUS_TEXT',
      auditNotes: 'Printed [PASSIVE] "If there is any [Opal] in your Adventure Area, draw 1 card" lacks trigger timing / per-turn cap in catalog text; guarded to prevent infinite draw loop pending official errata.',
    });
    return {
      cardId: card.id,
      cardNumber: card.cardNumber,
      printedNumber: card.printedNumber,
      name: card.name,
      subtype: card.subtype,
      abilities,
      overallStatus: 'AMBIGUOUS_TEXT',
      statusReason: abilities[0].auditNotes!,
      isVanilla: false,
    };
  }

  if (card.id === 'BP01::BP01-CR10') {
    abilities.push({
      id: `${card.id}#0`,
      sourceCardId: card.id,
      sourceCardNumber: card.cardNumber,
      sourcePrintedNumber: card.printedNumber,
      sourceName: card.name,
      subtype: card.subtype,
      kind: 'continuous',
      rawText: raw,
      condition: { type: 'NONE' },
      cost: { type: 'NONE' },
      instructions: [{ op: 'SCENE_UNTAP', owner: 'self', count: 2 }],
      duration: 'INSTANT',
      auditStatus: 'AMBIGUOUS_TEXT',
      auditNotes: 'Base catalog record is tagged [PASSIVE] "Choose 2 Scenes in your Scene Area, untap them", whereas foil siblings ※BP01-CR10 / ※BP01-CR10P are tagged [APPEAR]. Flagged for catalog verification.',
    });
    return {
      cardId: card.id,
      cardNumber: card.cardNumber,
      printedNumber: card.printedNumber,
      name: card.name,
      subtype: card.subtype,
      abilities,
      overallStatus: 'AMBIGUOUS_TEXT',
      statusReason: abilities[0].auditNotes!,
      isVanilla: false,
    };
  }

  // Vanilla / Placeholder cards (no rules text)
  const isBlankText = !raw || raw === '-' || raw.toLowerCase() === 'none';
  if (isBlankText) {
    abilities.push({
      id: `${card.id}#0`,
      sourceCardId: card.id,
      sourceCardNumber: card.cardNumber,
      sourcePrintedNumber: card.printedNumber,
      sourceName: card.name,
      subtype: card.subtype,
      kind: card.subtype === 'token' ? 'token' : 'vanilla',
      rawText: raw,
      condition: { type: 'NONE' },
      cost: { type: 'NONE' },
      instructions: [],
      duration: 'PERMANENT',
      auditStatus: 'IMPLEMENTED_NEEDS_TEST',
      auditNotes: `Vanilla ${card.subtype} (no active effect text).`,
    });
    return {
      cardId: card.id,
      cardNumber: card.cardNumber,
      printedNumber: card.printedNumber,
      name: card.name,
      subtype: card.subtype,
      abilities,
      overallStatus: 'IMPLEMENTED_NEEDS_TEST',
      statusReason: `Vanilla ${card.subtype} ready for behavioral check`,
      isVanilla: true,
    };
  }

  if (card.subtype === 'token') {
    abilities.push({
      id: `${card.id}#0`,
      sourceCardId: card.id,
      sourceCardNumber: card.cardNumber,
      sourcePrintedNumber: card.printedNumber,
      sourceName: card.name,
      subtype: card.subtype,
      kind: 'token',
      rawText: raw,
      condition: { type: 'NONE' },
      cost: { type: 'NONE' },
      instructions: compileInstructionClauses(raw, card),
      duration: 'INSTANT',
      auditStatus: 'IMPLEMENTED_NEEDS_TEST',
    });
  } else if (card.subtype === 'scene') {
    const isExplore = /\{?explore\}?/i.test(raw);
    abilities.push({
      id: `${card.id}#0`,
      sourceCardId: card.id,
      sourceCardNumber: card.cardNumber,
      sourcePrintedNumber: card.printedNumber,
      sourceName: card.name,
      subtype: card.subtype,
      kind: isExplore ? 'scene_explore' : 'scene_boost',
      rawText: raw,
      condition: parseConditionTextToNode(raw),
      cost: { type: 'TAP_SELF' },
      instructions: compileInstructionClauses(raw, card),
      duration: isExplore ? 'UNTIL_END_OF_TURN' : 'UNTIL_END_OF_CONTACT',
      auditStatus: 'IMPLEMENTED_NEEDS_TEST',
    });
  } else if (card.subtype === 'story') {
    abilities.push({
      id: `${card.id}#0`,
      sourceCardId: card.id,
      sourceCardNumber: card.cardNumber,
      sourcePrintedNumber: card.printedNumber,
      sourceName: card.name,
      subtype: card.subtype,
      kind: 'story',
      triggerEvent: 'ON_STORY_PROMOTE',
      rawText: raw,
      condition: parseConditionTextToNode(raw),
      cost: { type: 'NONE' },
      targetSpec: parseTargetSelector(raw),
      instructions: compileInstructionClauses(raw, card),
      duration: parseDuration(raw),
      auditStatus: 'IMPLEMENTED_NEEDS_TEST',
    });
  } else if (card.subtype === 'event') {
    abilities.push({
      id: `${card.id}#0`,
      sourceCardId: card.id,
      sourceCardNumber: card.cardNumber,
      sourcePrintedNumber: card.printedNumber,
      sourceName: card.name,
      subtype: card.subtype,
      kind: 'event',
      rawText: raw,
      condition: parseConditionTextToNode(raw),
      cost: { type: 'NONE' },
      targetSpec: parseTargetSelector(raw),
      instructions: compileInstructionClauses(raw, card),
      duration: parseDuration(raw),
      auditStatus: 'IMPLEMENTED_NEEDS_TEST',
    });
  } else if (card.subtype === 'item') {
    const parts = raw.split(/\n+|(?=Pre-plan:)/i).map((p) => p.trim()).filter(Boolean);
    parts.forEach((part, idx) => {
      const lowerPart = part.toLowerCase();
      let kind: AbilityKind = 'item_passive';
      if (lowerPart.startsWith('pre-plan')) kind = 'item_preplan';
      else if (lowerPart.includes('{adventure}') && lowerPart.includes('tap')) kind = 'item_activated';
      else if (lowerPart.includes('{farewell}')) kind = 'item_farewell';
      else if (lowerPart.includes('instead')) kind = 'item_replacement';

      abilities.push({
        id: `${card.id}#${idx}`,
        sourceCardId: card.id,
        sourceCardNumber: card.cardNumber,
        sourcePrintedNumber: card.printedNumber,
        sourceName: card.name,
        subtype: card.subtype,
        kind,
        rawText: part,
        condition: parseConditionTextToNode(part),
        cost: parseCostNode(undefined, part),
        targetSpec: parseTargetSelector(part),
        instructions: compileInstructionClauses(part, card),
        continuous: kind === 'item_passive' || kind === 'item_replacement' ? compileContinuousModifier(part, card) : undefined,
        duration: kind === 'item_passive' || kind === 'item_replacement' ? 'WHILE_ON_FIELD' : parseDuration(part),
        auditStatus: 'IMPLEMENTED_NEEDS_TEST',
      });
    });
  } else {
    // Character cards (may have multiple abilities in card.effects[])
    const entries =
      card.effects.length > 0
        ? card.effects
        : [{ type: 'passive' as const, text: raw }];
    entries.forEach((entry, idx) => {
      const et = entry.type;
      const triggerEvent: TriggerEventType | undefined =
        et === 'appear'
          ? 'ON_ENTER_ADVENTURE'
          : et === 'farewell'
            ? 'ON_RETIRE'
            : et === 'preplan'
              ? 'ON_PREPLAN_ACTIVATED'
              : et === 'passive'
                ? inferTriggerFromPassiveText(entry.text)
                : undefined;

      const kind: AbilityKind =
        et === 'appear'
          ? 'appear'
          : et === 'farewell'
            ? 'farewell'
            : et === 'activated'
              ? 'activated'
              : et === 'preplan'
                ? 'preplan'
                : triggerEvent
                  ? 'triggered'
                  : 'continuous';

      abilities.push({
        id: `${card.id}#${idx}`,
        sourceCardId: card.id,
        sourceCardNumber: card.cardNumber,
        sourcePrintedNumber: card.printedNumber,
        sourceName: card.name,
        subtype: card.subtype,
        kind,
        rawText: entry.text,
        triggerEvent,
        condition: parseConditionTextToNode(entry.text),
        cost: parseCostNode(entry.cost, entry.text),
        targetSpec: parseTargetSelector(entry.text),
        instructions: compileInstructionClauses(entry.text, card),
        continuous: kind === 'continuous' ? compileContinuousModifier(entry.text, card) : undefined,
        duration: kind === 'continuous' ? 'WHILE_ON_FIELD' : parseDuration(entry.text),
        auditStatus: 'IMPLEMENTED_NEEDS_TEST',
      });
    });
  }

  return {
    cardId: card.id,
    cardNumber: card.cardNumber,
    printedNumber: card.printedNumber,
    name: card.name,
    subtype: card.subtype,
    abilities,
    overallStatus: abilities[0]?.auditStatus ?? 'IMPLEMENTED_NEEDS_TEST',
    statusReason: `Compiled into ${abilities.length} declarative ability node(s)`,
    isVanilla: false,
  };
}

// ---------------------------------------------------------------------------
// Registry Cache & Verification Tracking
// ---------------------------------------------------------------------------

class AbilityRegistry {
  private cache = new Map<string, CardAbilityCompilation>();
  private verifiedTestsByCardId = new Map<string, Set<string>>();
  private lastCatalogSize = -1;

  private ensureBuilt(): void {
    const cards = cardDB.getAllCards();
    if (cards.length === this.lastCatalogSize && this.cache.size > 0) return;
    this.cache.clear();
    for (const card of cards) {
      this.cache.set(card.id, compileSingleCard(card));
    }
    this.lastCatalogSize = cards.length;
  }

  public getCompilation(cardId: string): CardAbilityCompilation | undefined {
    this.ensureBuilt();
    const base = this.cache.get(cardId);
    if (!base) return undefined;
    if (base.overallStatus === 'AMBIGUOUS_TEXT') return base;

    const tests = this.verifiedTestsByCardId.get(cardId);
    if (tests && tests.size > 0 && base.overallStatus === 'IMPLEMENTED_NEEDS_TEST') {
      return {
        ...base,
        overallStatus: 'IMPLEMENTED_VERIFIED',
        statusReason: `Verified by behavioral assertion(s): ${Array.from(tests).slice(0, 3).join(', ')}`,
        abilities: base.abilities.map((a) => ({
          ...a,
          auditStatus: a.auditStatus === 'IMPLEMENTED_NEEDS_TEST' ? 'IMPLEMENTED_VERIFIED' : a.auditStatus,
        })),
      };
    }
    return base;
  }

  public getCardAbilities(cardId: string): AbilityDefinition[] {
    return this.getCompilation(cardId)?.abilities ?? [];
  }

  public getAllCompilations(): CardAbilityCompilation[] {
    this.ensureBuilt();
    return Array.from(this.cache.keys()).map((id) => this.getCompilation(id)!);
  }

  public markCardVerified(cardId: string, testLabel: string): void {
    const existing = this.verifiedTestsByCardId.get(cardId) ?? new Set<string>();
    existing.add(testLabel);
    this.verifiedTestsByCardId.set(cardId, existing);
  }

  public clearVerifications(): void {
    this.verifiedTestsByCardId.clear();
  }

  public clearCache(): void {
    this.cache.clear();
    this.lastCatalogSize = -1;
  }

  public getVerifiedTestLabels(cardId: string): string[] {
    return Array.from(this.verifiedTestsByCardId.get(cardId) ?? []);
  }

  public getAuditSummary(): Record<AbilityAuditStatus, number> & { totalCards: number; vanillaCards: number; abilityCount: number } {
    const all = this.getAllCompilations();
    const summary: Record<AbilityAuditStatus, number> & { totalCards: number; vanillaCards: number; abilityCount: number } = {
      IMPLEMENTED_VERIFIED: 0,
      IMPLEMENTED_NEEDS_TEST: 0,
      PARTIALLY_IMPLEMENTED: 0,
      MISSING_IMPLEMENTATION: 0,
      AMBIGUOUS_TEXT: 0,
      UNSUPPORTED: 0,
      totalCards: all.length,
      vanillaCards: 0,
      abilityCount: 0,
    };
    for (const c of all) {
      summary[c.overallStatus]++;
      if (c.isVanilla) summary.vanillaCards++;
      summary.abilityCount += c.abilities.length;
    }
    return summary;
  }

  public getIndexedFieldAbilities(
    state: GameState,
    playerIndex: 0 | 1,
    triggerEvent: TriggerEventType
  ): Array<{ slotIndex: number; charUid: string; ability: AbilityDefinition }> {
    const out: Array<{ slotIndex: number; charUid: string; ability: AbilityDefinition }> = [];
    const p = state.players[playerIndex];
    for (let s = 0; s < p.adventureSlots.length; s++) {
      const ch = p.adventureSlots[s];
      if (!ch) continue;
      for (const ab of this.getCardAbilities(ch.cardId)) {
        if (ab.triggerEvent === triggerEvent) {
          out.push({ slotIndex: s, charUid: ch.uid, ability: ab });
        }
      }
      for (const item of ch.adornedItems) {
        for (const ab of this.getCardAbilities(item.cardId)) {
          if (ab.triggerEvent === triggerEvent) {
            out.push({ slotIndex: s, charUid: ch.uid, ability: ab });
          }
        }
      }
    }
    return out;
  }
}

export const abilityRegistry = new AbilityRegistry();
export { parseConditionTextToNode, parseTargetSelector, compileInstructionClauses };
