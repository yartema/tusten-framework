# Изображения tusten — руководство пользователя

`<Image>` решает две задачи: резервирует место (нет CLS и «прыжков» текста) и
отдаёт браузеру несколько размеров/форматов, чтобы на телефоне не грузить
десктопный оригинал. С включённой оптимизацией варианты генерирует `sharp`:
на сборке — в `dist/client`, в dev — на лету.

## Быстрый старт

```bash
pnpm add sharp
```

```ts
// tusten.config.ts
import { defineConfig } from '@tusten/core'

export default defineConfig({
    client: {
        images: {},
    },
})
```

```tsx
import { Image } from '@tusten/core/client'

export function Hero(): JSX.Element {
    return (
        <Image
            src="/images/cover.jpg"
            alt="Команда на конференции"
            width={1600}
            height={900}
            sizes="(min-width: 1024px) 50vw, 100vw"
            priority
        />
    )
}
```

`src` — обычный URL из `public/` (`/images/cover.jpg`) или импортированный
Vite-ассет. `width`/`height` — размеры исходника: без них браузер не знает
пропорции и сдвигает контент при загрузке.

## API

| Проп            | Тип                           | По умолчанию          | Описание                                            |
| --------------- | ----------------------------- | --------------------- | --------------------------------------------------- |
| `src`           | `string`                      | —                     | URL изображения                                     |
| `alt`           | `string`                      | —                     | Альтернативный текст; для декоративных — `""`       |
| `width`         | `number`                      | —                     | Ширина исходника                                    |
| `height`        | `number`                      | —                     | Высота исходника                                    |
| `sizes`         | `string`                      | —                     | Подсказка браузеру, сколько места занимает картинка |
| `priority`      | `boolean`                     | `false`               | LCP: `loading="eager"` + `fetchpriority="high"`     |
| `loading`       | `'eager' \| 'lazy'`           | `lazy` / `eager`      | Переопределить `loading`                            |
| `decoding`      | `'async' \| 'sync' \| 'auto'` | `'async'`             | Переопределить `decoding`                           |
| `fetchPriority` | `'high' \| 'low' \| 'auto'`   | `high` при `priority` | Переопределить `fetchpriority`                      |
| `className`     | `string`                      | —                     | CSS-класс                                           |
| `style`         | `CSSProperties`               | —                     | Inline-стили                                        |

Без `client.images` компонент рендерит обычный `<img>`: размеры, `alt`,
`loading="lazy"`, `decoding="async"`. Это уже убирает предупреждения Lighthouse
про `width/height` и откладывает загрузку за пределами экрана.

## Что генерируется

Для `/images/cover.jpg` шириной 1600 px при настройках по умолчанию:

```text
/images/cover-w320.avif
/images/cover-w320.webp
/images/cover-w320.jpg
/images/cover-w640.avif
/images/cover-w640.webp
/images/cover-w640.jpg
...
/images/cover-w1280.avif
/images/cover-w1280.webp
/images/cover-w1280.jpg
```

- Варианты шире исходника не создаются (никакого апскейла).
- Fallback в исходном формате нужен для `<img>`: браузеры без avif/webp
  получат обычный jpg/png.
- Названия детерминированы (`-w<width>.<ext>`), поэтому `<Image>` собирает
  `srcset` без знания о сборке.
- SVG и GIF не ресайзятся: вектор и анимацию лучше отдавать как есть.

С оптимизацией разметка выглядит так:

```html
<picture>
    <source type="image/avif" srcset="/images/cover-w320.avif 320w, ..." sizes="..." />
    <source type="image/webp" srcset="/images/cover-w320.webp 320w, ..." sizes="..." />
    <img
        src="/images/cover.jpg"
        srcset="/images/cover-w320.jpg 320w, ..., /images/cover.jpg 1600w"
        width="1600"
        height="900"
        loading="lazy"
        decoding="async"
    />
</picture>
```

`srcset` строится только для внутренних URL с растровым расширением. Внешние
домены, `data:`-URL и эндпоинты без расширения (`/image?id=1`) рендерятся как
обычный `<img>`.

## Настройки

```ts
export default defineConfig({
    client: {
        images: {
            // Ширины вариантов. Сортируются, дубликаты убираются.
            widths: [320, 640, 960, 1280, 1920],
            // Дополнительные форматы; оригинал всегда идёт fallback'ом.
            formats: ['avif', 'webp'],
            // Качество avif/webp/jpeg, 1–100.
            quality: 75,
        },
    },
})
```

`images: false` или отсутствие секции выключает оптимизацию. Подробности и
валидация — [`Config.md`](Config.md#clientimages).

## Как это работает

### Сборка

`tusten build` после Vite-сборки обходит `dist/client`: копии `public/` и
хэшированные ассеты из `assets/`. Исходники читаются `sharp`, варианты
пишутся рядом. `tusten start` раздаёт их как обычную статику.

Если `client.images` включён, а `sharp` не установлен, сборка падает с
`TustenError`:

```text
client.images requires the optional "sharp" package. Install it in your app: pnpm add sharp
```

Так лучше, чем молча получить `srcset` на несуществующие файлы.

### Dev

Vite-middleware перехватывает `/photo-w640.avif`, находит исходник в `public/`
или в корне проекта и генерирует вариант в памяти (кэш до 100 вариантов).
Поэтому dev и production отдают одинаковые URL, а `srcset` не зависит от
режима.

Если `sharp` не установлен, dev-сервер пишет предупреждение и отдаёт оригинал:
страница продолжает работать, просто без экономии трафика.

### Гидратация

Конфигурация изображений записывается в `globalThis` до первого рендера на
сервере и до гидрации в браузере. Обе стороны строят один и тот же `srcset`,
поэтому SSR и клиент совпадают.

## LCP и приоритеты

- `priority` ставьте **только** на главное изображение первого экрана: оно
  грузится eagerly и с высоким приоритетом.
- Остальные картинки оставляйте lazy: браузер сам решит, когда их грузить.
- `sizes` должен описывать реальную ширину на странице. Примеры:
    - карточка в сетке: `"(min-width: 768px) 50vw, 100vw"`;
    - контентная колонка: `"(min-width: 1024px) 768px, 100vw"`;
    - фиксированная миниатюра: `"96px"`.
- Без `sizes` браузер считает, что картинка занимает `100vw`, и может выбрать
  слишком большой вариант.

## Ограничения

- Поддерживаются jpg/jpeg, png, webp, avif. SVG и GIF отдаются как есть.
- Нужен `sharp` (опциональный peer-dependency). Пакет нативный: в Docker
  ставьте его на этапе сборки/установки зависимостей.
- Варианты генерируются для ширин из конфига. Если нужны другие ширины —
  измените `client.images.widths`, а не `srcset` вручную.
- `<Image>` не создаёт blur-placeholder и не управляет `object-fit` — это
  стили через `className` / `style`.
- Каталог `public/` не хэшируется: изменённая картинка может остаться в кэше
  браузера. Для тяжёлых изображений импортируйте их из `client/` — Vite
  добавит хэш в имя.
