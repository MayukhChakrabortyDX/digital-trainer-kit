import React, { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Input,
  Tab,
  TabList,
  Text,
} from '@fluentui/react-components';
import { Add16Regular, Dismiss20Regular, Search20Regular } from '@fluentui/react-icons';
import { IC_CATALOG } from '../data/ics';
import type { IcDefinition } from '../types/trainer';

interface IcTrayModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPickIc: (icId: string) => void;
}

const CATEGORIES = ['All', 'Basic Gates', 'Flip-Flops', 'Combinational', 'Arithmetic'] as const;

export const IcTrayModal: React.FC<IcTrayModalProps> = ({
  isOpen,
  onClose,
  onPickIc,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return IC_CATALOG.filter((ic) => {
      if (category !== 'All' && ic.category !== category) return false;
      if (!q) return true;
      return (
        ic.id.toLowerCase().includes(q) ||
        ic.name.toLowerCase().includes(q) ||
        ic.title.toLowerCase().includes(q) ||
        ic.description.toLowerCase().includes(q)
      );
    });
  }, [search, category]);

  const renderMiniPinout = (ic: IcDefinition) => {
    const half = ic.pinCount / 2;
    const topPins = Array.from({ length: half }, (_, i) => ic.pinCount - i);
    const botPins = Array.from({ length: half }, (_, i) => i + 1);
    return (
      <div className="mini-pinout">
        <div className="mini-pin-row">
          {topPins.map((p) => {
            const def = ic.pins.find((x) => x.pin === p);
            return (
              <span
                key={p}
                className={`mini-pin dir-${def?.direction.toLowerCase()}`}
                title={`Pin ${p}: ${def?.name}`}
              >
                {def?.name}
              </span>
            );
          })}
        </div>
        <div className="mini-ic-bar">
          <span>{ic.name}</span>
        </div>
        <div className="mini-pin-row">
          {botPins.map((p) => {
            const def = ic.pins.find((x) => x.pin === p);
            return (
              <span
                key={p}
                className={`mini-pin dir-${def?.direction.toLowerCase()}`}
                title={`Pin ${p}: ${def?.name}`}
              >
                {def?.name}
              </span>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface className="fluent-ic-dialog">
        <DialogBody>
          <DialogTitle
            action={
              <Button
                appearance="subtle"
                aria-label="close"
                icon={<Dismiss20Regular />}
                onClick={onClose}
              />
            }
          >
            74xx TTL IC Component Catalog
          </DialogTitle>
          <DialogContent className="fluent-dialog-content">
            <div className="tray-filters-fluent">
              <Input
                contentBefore={<Search20Regular />}
                placeholder="Search IC (e.g. 7400, NAND, Flip-Flop, Adder)..."
                value={search}
                onChange={(_, data) => setSearch(data.value)}
                style={{ flex: 1, minWidth: 220 }}
              />
              <TabList
                size="small"
                selectedValue={category}
                onTabSelect={(_, data) =>
                  setCategory(data.value as (typeof CATEGORIES)[number])
                }
              >
                {CATEGORIES.map((cat) => (
                  <Tab key={cat} value={cat}>
                    {cat}
                  </Tab>
                ))}
              </TabList>
            </div>

            <div className="tray-grid">
              {filtered.map((ic) => (
                <Card key={ic.id} className="ic-card-fluent" appearance="outline">
                  <div className="ic-card-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Text weight="bold" font="monospace" size={400}>
                        {ic.name}
                      </Text>
                      <Badge size="small" appearance="tint" color="informative">
                        DIP-{ic.pinCount}
                      </Badge>
                    </div>
                    <Badge size="small" appearance="outline" color="subtle">
                      {ic.category}
                    </Badge>
                  </div>
                  <Text weight="semibold" size={300}>
                    {ic.title}
                  </Text>
                  <Text size={200} style={{ color: '#94a3b8', flex: 1 }}>
                    {ic.description}
                  </Text>
                  {renderMiniPinout(ic)}
                  <Button
                    appearance="primary"
                    size="small"
                    icon={<Add16Regular />}
                    onClick={() => {
                      onPickIc(ic.id);
                      onClose();
                    }}
                  >
                    Place on Breadboard
                  </Button>
                </Card>
              ))}
              {filtered.length === 0 && (
                <div className="tray-empty">No matching 74xx ICs found.</div>
              )}
            </div>
          </DialogContent>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};
