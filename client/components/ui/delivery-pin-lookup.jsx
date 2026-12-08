import {Button} from '@heroui/react';
import {useEffect, useRef, useState} from 'react';

const locating = 'Finding your location…';
const unavailable = 'We couldn’t detect a delivery PIN here. Enter it manually.';

export function DeliveryPinLookup({form}) {
  const t = window.CustomerLocale.text;
  const pending = useRef(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    function cancel() {
      pending.current?.abort();
      pending.current = null;
    }
    function reset(event) {
      if (event.type === 'input' && event.target.name !== 'pin') return;
      cancel();
      setMessage('');
    }
    form.addEventListener('input', reset);
    form.addEventListener('submit', reset);
    return () => {
      cancel();
      form.removeEventListener('input', reset);
      form.removeEventListener('submit', reset);
    };
  }, [form]);

  async function detect() {
    if (pending.current) return;
    if (!window.isSecureContext) return setMessage('Location access needs HTTPS or localhost.');
    if (!navigator.geolocation) return setMessage('Location is unavailable in this browser.');

    const request = new AbortController();
    pending.current = request;
    setMessage(locating);
    const isCurrent = () => pending.current === request && form.isConnected;
    let timeout;
    try {
      const {coords} = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy:true, timeout:12000, maximumAge:60000
        });
      });
      if (!isCurrent()) return;
      timeout = setTimeout(() => request.abort(), 15000);
      const {response, data:pin} = await window.SolarApi.request('/public/locations/delivery-pin', {
        method:'POST', signal:request.signal,
        body:{latitude:coords.latitude, longitude:coords.longitude}
      });
      if (!isCurrent()) return;
      if (!response.ok || typeof pin !== 'string' || !/^[1-9]\d{5}$/.test(pin)) {
        setMessage(unavailable);
        return;
      }
      const input = form.elements.namedItem('pin');
      pending.current = null;
      input.value = pin;
      input.dispatchEvent(new Event('input', {bubbles:true}));
      setMessage('Check the detected PIN, then select Show sellers.');
    } catch (error) {
      if (!isCurrent()) return;
      if (error.code === 1) setMessage('Allow location access or enter your PIN.');
      else if (error.code === 3) setMessage('Location request timed out. Try again.');
      else setMessage(unavailable);
    } finally {
      clearTimeout(timeout);
      if (pending.current === request) pending.current = null;
    }
  }

  const busy = message === locating;
  return <>
    <Button type="button" variant="flat" radius="full" className="sm-detect-pin"
      data-detect-delivery-pin="" aria-describedby="sm-delivery-pin-status"
      aria-busy={busy} isDisabled={busy} isLoading={busy} onPress={detect}
      startContent={<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/>
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2"/>
      </svg>}>
      {t('Use my location')}
    </Button>
    <span id="sm-delivery-pin-status" role="status" data-delivery-pin-status="">
      {message && t(message)}
    </span>
  </>;
}
