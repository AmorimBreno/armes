from collections import deque
from enum import Enum

from .models import Order, OutOfStock


class OrderStatus(Enum):
    PLACED = "placed"
    CANCELLED = "cancelled"
    REJECTED = "rejected"


_subscribers = {}
_queue = deque()
_dispatching = False
_errors = []


def subscribe(topic, fn):
    token = object()
    _subscribers.setdefault(topic, []).append((token, fn))

    def unsubscribe():
        lst = _subscribers.get(topic, [])
        for i, (t, _) in enumerate(lst):
            if t is token:
                del lst[i]
                break

    return unsubscribe


def emit(topic, payload=None):
    global _dispatching
    _queue.append((topic, payload))
    if _dispatching:
        return
    _dispatching = True
    try:
        while _queue:
            t, p = _queue.popleft()
            handlers = list(_subscribers.get(t, []))
            if t != "*":
                handlers += list(_subscribers.get("*", []))
            for _, fn in handlers:
                try:
                    fn(t, p)
                except Exception as exc:
                    _errors.append((t, exc))
    finally:
        _dispatching = False


def reset_subscribers():
    _subscribers.clear()
    _queue.clear()
    _errors.clear()


def handler_errors():
    return list(_errors)


_orders = {}
_next_id = 1


def reset():
    global _next_id
    _orders.clear()
    _next_id = 1


def get_order(order_id):
    return _orders[order_id]


def place_order(lines):
    global _next_id
    oid = _next_id
    _next_id += 1
    order = Order(id=oid, lines=[tuple(l) for l in lines], total=pricing.total(lines), status=None)
    _orders[oid] = order
    done = []
    try:
        for sku, qty in order.lines:
            inventory.reserve(sku, qty)
            done.append((sku, qty))
    except OutOfStock as exc:
        for sku, qty in done:
            inventory.release(sku, qty)
        order.status = OrderStatus.REJECTED
        emit("order.rejected", {"id": oid, "sku": exc.sku})
        raise
    order.status = OrderStatus.PLACED
    emit("order.placed", {"id": oid, "total": order.total})
    return order


def cancel_order(order_id):
    order = _orders[order_id]
    if order.status is not OrderStatus.PLACED:
        raise ValueError(f"order {order_id} is {order.status.value}")
    for sku, qty in order.lines:
        inventory.release(sku, qty)
    order.status = OrderStatus.CANCELLED
    emit("order.cancelled", {"id": order_id})
    return order


from . import inventory, pricing  # noqa: E402
