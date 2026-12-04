// A labelled form field. It wires up the accessibility attributes for you:
//   <Field label="Email" error={err} hint="..."><input className="input" /></Field>
// The child gets an id, aria-describedby (hint + error) and aria-invalid.
import { cloneElement, isValidElement, useId } from 'react';
import Icon from './Icon.jsx';

export default function Field({ label, hint, error, required, optional, children, className = '' }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  const control = isValidElement(children)
    ? cloneElement(children, {
        id: children.props.id ?? id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? 'true' : undefined,
        'aria-required': required ? 'true' : undefined,
      })
    : children;

  return (
    <div className={`field ${className}`.trim()}>
      <label className="field__label" htmlFor={children?.props?.id ?? id}>
        {label}
        {required && (
          <span className="field__required" aria-hidden="true">
            *
          </span>
        )}
        {optional && <span className="field__optional">(optional)</span>}
      </label>
      {control}
      {hint && (
        <span id={hintId} className="field__hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={errorId} className="field__error" role="alert">
          <Icon name="alert" />
          {error}
        </span>
      )}
    </div>
  );
}
