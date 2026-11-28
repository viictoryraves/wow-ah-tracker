package blizzard

import (
	"encoding/json"
	"strings"
)

// shown is a value the static data spells out as text in every language.
type shown struct {
	DisplayString localized `json:"display_string"`
}

// preview is the part of an item's static data that spells out its tooltip. Every text comes already written and
// translated by Blizzard; this only picks the lines the game shows and puts them in its order.
type preview struct {
	Binding *struct {
		Name localized `json:"name"`
	} `json:"binding"`
	UniqueEquipped localized `json:"unique_equipped"`
	InventoryType  *struct {
		Type string    `json:"type"`
		Name localized `json:"name"`
	} `json:"inventory_type"`
	ItemSubclass *struct {
		Name localized `json:"name"`
	} `json:"item_subclass"`
	SubclassHidden bool `json:"is_subclass_hidden"`
	Weapon         *struct {
		Damage      *shown `json:"damage"`
		AttackSpeed *shown `json:"attack_speed"`
		DPS         *shown `json:"dps"`
	} `json:"weapon"`
	Armor *struct {
		Display *shown `json:"display"`
	} `json:"armor"`
	Stats []struct {
		Display *shown `json:"display"`
	} `json:"stats"`
	Charges      *shown `json:"charges"`
	Durability   *shown `json:"durability"`
	Requirements *struct {
		Level *shown `json:"level"`
		Skill *shown `json:"skill"`
	} `json:"requirements"`
	CraftingReagent localized `json:"crafting_reagent"`
	Spells          []struct {
		Description localized `json:"description"`
	} `json:"spells"`
	Description localized `json:"description"`
}

// notEquippable is the inventory type of an item that goes in no slot: the game shows no slot line for it.
const notEquippable = "NON_EQUIP"

// tooltipOf writes an item's tooltip, one line per row, from its preview_item, with each text picked in a language
// (see english and spanishOrEnglish). It is best effort: a field of an unexpected shape costs its own line, never the
// rest, and an item with nothing to show gives "".
func tooltipOf(raw json.RawMessage, pick func(localized) string) string {
	var p preview
	_ = json.Unmarshal(raw, &p) // a field that does not fit is skipped, the rest is still read
	var lines []string
	add := func(text string) {
		// the texts carry their own line breaks, with blank lines between paragraphs
		for _, line := range strings.Split(strings.ReplaceAll(text, "\r", ""), "\n") {
			if line = strings.TrimSpace(line); line != "" {
				lines = append(lines, line)
			}
		}
	}
	addShown := func(s *shown) {
		if s != nil {
			add(pick(s.DisplayString))
		}
	}

	if p.Binding != nil {
		add(pick(p.Binding.Name))
	}
	add(pick(p.UniqueEquipped))
	var slot []string
	if p.InventoryType != nil && p.InventoryType.Type != notEquippable {
		slot = append(slot, strings.TrimSpace(pick(p.InventoryType.Name)))
	}
	if p.ItemSubclass != nil && !p.SubclassHidden {
		slot = append(slot, strings.TrimSpace(pick(p.ItemSubclass.Name)))
	}
	add(strings.Join(nonEmpty(slot), " · "))
	if p.Weapon != nil {
		addShown(p.Weapon.Damage)
		addShown(p.Weapon.AttackSpeed)
		addShown(p.Weapon.DPS)
	}
	if p.Armor != nil {
		addShown(p.Armor.Display)
	}
	for _, stat := range p.Stats {
		addShown(stat.Display)
	}
	addShown(p.Charges)
	addShown(p.Durability)
	if p.Requirements != nil {
		addShown(p.Requirements.Level)
		addShown(p.Requirements.Skill)
	}
	add(pick(p.CraftingReagent))
	for _, spell := range p.Spells {
		add(pick(spell.Description))
	}
	add(pick(p.Description))
	return strings.Join(lines, "\n")
}

func nonEmpty(parts []string) []string {
	var out []string
	for _, p := range parts {
		if p != "" {
			out = append(out, p)
		}
	}
	return out
}

// spanishOrEnglish picks the Spanish text, or the English one for a line Blizzard has no Spanish for yet, so the
// Spanish tooltip is never missing a line.
func spanishOrEnglish(l localized) string {
	if v := l.spanish(); v != "" {
		return v
	}
	return l.english()
}
