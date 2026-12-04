// Accessible dropdown menu (menu button pattern):
//  - the trigger has aria-haspopup / aria-expanded
//  - opening moves focus to the first item; Up/Down/Home/End move between items
//  - Esc or Tab closes it; Esc returns focus to the trigger; clicking outside closes it
import { useEffect, useId, useRef, useState } from 'react';

export default function Menu({ trigger, header, items, placement = 'down' }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const menuId = useId();

  const itemEls = () => [...(listRef.current?.querySelectorAll('[role="menuitem"]') ?? [])];

  useEffect(() => {
    if (!open) return undefined;
    itemEls()[0]?.focus();
    const onPointer = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  function onKeyDown(e) {
    const els = itemEls();
    const index = els.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      els[(index + 1) % els.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      els[(index - 1 + els.length) % els.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      els[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      els.at(-1)?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  }

  return (
    <div className="menu" ref={rootRef} onKeyDown={open ? onKeyDown : undefined}>
      {trigger({
        ref: buttonRef,
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': open ? menuId : undefined,
        onClick: () => setOpen((o) => !o),
      })}
      {open && (
        <div className={`menu__list menu__list--${placement}`} id={menuId}>
          {header && <div className="menu__header">{header}</div>}
          <ul role="menu" ref={listRef} style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            {items.map((item) => (
              <li key={item.label} role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="menu__item"
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                >
                  {item.icon}
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
