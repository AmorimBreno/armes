from . import inventory, pricing
from .events import subscribe, emit, reset_subscribers, handler_errors
from .models import Order, OrderStatus, OutOfStock

__all__ = ["subscribe", "emit", "reset_subscribers", "handler_errors", "OrderStatus", "place_order", "cancel_order", "get_order", "reset"]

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

