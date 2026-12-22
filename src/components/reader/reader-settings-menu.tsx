import { TypeIcon } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  DIRECTIONS,
  FONTS,
  LEADINGS,
  MODES,
  parseReaderSettings,
  SAVERS,
  SIZES,
  SPREADS,
  THEMES,
  type ReaderSettings,
} from "@/lib/reader-settings";
import tr from "@/messages/tr.json";

const t = tr.reader;

function Choice<Value extends string>({
  legend,
  values,
  labels,
  value,
  onChange,
}: {
  legend: string;
  values: readonly Value[];
  labels: Record<Value, string>;
  value: Value;
  onChange: (value: Value) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {values.map((item) => (
          <label
            key={item}
            className="flex min-h-9 cursor-pointer items-center rounded-md border border-input px-3 has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={item === value}
              onChange={() => onChange(item)}
            />
            {labels[item]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Seçim hemen uygulanır, metin arkada görünür kalır. */
export function ReaderSettingsMenu({
  settings,
  onChange,
  themeClass,
  visual = false,
  paged = false,
}: {
  settings: ReaderSettings;
  onChange: (next: Partial<ReaderSettings>) => void;
  themeClass?: string;
  /** Görsel bölüm: yazı ayarları yerine veri tasarrufu. */
  visual?: boolean;
  /** Sayfa sayfa okuma: yön ve sayfa düzeni de seçilir. */
  paged?: boolean;
}) {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
        <TypeIcon />
        {t.settings}
      </PopoverTrigger>
      {/* Pencere sayfanın dışında açılır, okuma temasını ayrıca alır. */}
      <PopoverContent className={themeClass}>
        <PopoverTitle>{t.settings}</PopoverTitle>
        <div className="mt-4 grid gap-5">
          <Choice
            legend={t.theme}
            values={THEMES}
            labels={t.themes}
            value={settings.theme}
            onChange={(theme) => onChange({ theme })}
          />
          {visual && (
            <Choice
              legend={t.mode}
              values={MODES}
              labels={t.modes}
              value={settings.mode}
              onChange={(mode) => onChange({ mode })}
            />
          )}
          {paged && (
            <>
              <Choice
                legend={t.paged.direction}
                values={DIRECTIONS}
                labels={t.paged.directions}
                value={settings.direction}
                onChange={(direction) => onChange({ direction })}
              />
              <div>
                <Choice
                  legend={t.paged.spread}
                  values={SPREADS}
                  labels={t.paged.spreads}
                  value={settings.spread}
                  onChange={(spread) => onChange({ spread })}
                />
                <p className="mt-2 text-sm text-muted-foreground">
                  {t.paged.spreadHint}
                </p>
              </div>
            </>
          )}
          {visual ? (
            <div>
              <Choice
                legend={t.saver}
                values={SAVERS}
                labels={t.savers}
                value={settings.saver}
                onChange={(saver) => onChange({ saver })}
              />
              <p className="mt-2 text-sm text-muted-foreground">
                {t.saverHint}
              </p>
            </div>
          ) : (
            <>
              <Choice
                legend={t.size}
                values={SIZES}
                labels={t.sizes}
                value={settings.size}
                onChange={(size) => onChange({ size })}
              />
              <Choice
                legend={t.font}
                values={FONTS}
                labels={t.fonts}
                value={settings.font}
                onChange={(font) => onChange({ font })}
              />
              <Choice
                legend={t.leading}
                values={LEADINGS}
                labels={t.leadings}
                value={settings.leading}
                onChange={(leading) => onChange({ leading })}
              />
            </>
          )}
          <Button
            variant="outline"
            onClick={() => onChange(parseReaderSettings())}
          >
            {t.reset}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
